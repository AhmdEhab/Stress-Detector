/**
 * audioProcessor.js
 * Handles Web Audio API context for visualization AND 
 * MediaRecorder to capture chunks for scientific backend analysis.
 */

class AudioProcessor {
    constructor() {
        this.audioContext = null;
        this.analyser = null;
        this.microphone = null;
        this.audioElementSource = null;
        this.audioElement = new Audio();
        
        // MediaRecorder for chunking
        this.mediaRecorder = null;
        this.chunkInterval = 3000; // 3 seconds per scientific analysis chunk
        this.recordingStream = null;
        
        // Data buffers for visualization
        this.timeData = null;
        this.frequencyData = null;
        
        this.isRecording = false;
        
        // Data for ScriptProcessorNode chunking
        this.scriptNode = null;
        this.dummyGain = null;
        this.audioChunks = [];
        this.chunkIntervalId = null;
        
        // Callbacks
        this.onDataAvailable = null; // High-frequency, for UI Canvas
        this.onAnalysisResult = null; // Low-frequency, from Python Backend
        this.onAnalysisError = null;
    }

    async init() {
        if (!this.audioContext) {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            this.analyser = this.audioContext.createAnalyser();
            this.analyser.fftSize = 2048;
            this.analyser.smoothingTimeConstant = 0.8;
            
            const bufferLength = this.analyser.frequencyBinCount;
            this.timeData = new Float32Array(this.analyser.fftSize); 
            this.frequencyData = new Uint8Array(bufferLength);
        }
        
        if (this.audioContext.state === 'suspended') {
            await this.audioContext.resume();
        }
    }

    async startMicrophone() {
        await this.init();
        
        try {
            this.recordingStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            
            // 1. Setup Visualization node
            this.microphone = this.audioContext.createMediaStreamSource(this.recordingStream);
            this.microphone.connect(this.analyser);
            
            // 2. Setup MediaRecorder for backend chunking
            this.setupMediaRecorder(this.recordingStream);
            
            this.isRecording = true;
            this.processAudio(); // Start visual loop
            return true;
        } catch (err) {
            console.error('Error accessing microphone:', err);
            return false;
        }
    }

    setupMediaRecorder(stream) {
        // Use ScriptProcessorNode to capture raw PCM data and convert to standard WAV
        // to ensure compatibility with Python's soundfile library.
        const bufferSize = 4096;
        this.scriptNode = this.audioContext.createScriptProcessor(bufferSize, 1, 1);
        
        // Dummy gain node connected to destination to force the script node to fire
        this.dummyGain = this.audioContext.createGain();
        this.dummyGain.gain.value = 0;
        
        this.microphone.connect(this.scriptNode);
        this.scriptNode.connect(this.dummyGain);
        this.dummyGain.connect(this.audioContext.destination);
        
        this.audioChunks = [];
        
        this.scriptNode.onaudioprocess = (e) => {
            if (!this.isRecording) return;
            const channelData = e.inputBuffer.getChannelData(0);
            // Must copy the data, otherwise it's overwritten
            this.audioChunks.push(new Float32Array(channelData));
        };
        
        // Send chunks periodically
        this.chunkIntervalId = setInterval(() => {
            if (this.audioChunks.length > 0 && this.isRecording) {
                const length = this.audioChunks.reduce((acc, chunk) => acc + chunk.length, 0);
                const merged = new Float32Array(length);
                let offset = 0;
                for (const chunk of this.audioChunks) {
                    merged.set(chunk, offset);
                    offset += chunk.length;
                }
                this.audioChunks = []; // reset for next chunk
                
                const wavBlob = this.floatToWavBlob(merged, this.audioContext.sampleRate);
                this.sendToBackend(wavBlob);
            }
        }, this.chunkInterval);
    }

    async startFile(file) {
        await this.init();
        this.stop();
        
        // 1. Decode the audio and send it to the backend as a standard WAV file
        try {
            const arrayBuffer = await file.arrayBuffer();
            const audioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);
            const floatData = audioBuffer.getChannelData(0);
            const wavBlob = this.floatToWavBlob(floatData, audioBuffer.sampleRate);
            this.sendToBackend(wavBlob);
        } catch (err) {
            console.error("Error decoding audio file:", err);
            if (this.onAnalysisError) this.onAnalysisError("Could not decode audio file.");
            return false;
        }
        
        // 2. Play the file through Web Audio API for visualization
        const url = URL.createObjectURL(file);
        this.audioElement.src = url;
        
        if (!this.audioElementSource) {
            this.audioElementSource = this.audioContext.createMediaElementSource(this.audioElement);
        }
        
        this.audioElementSource.disconnect();
        this.audioElementSource.connect(this.analyser);
        this.analyser.connect(this.audioContext.destination);
        
        this.audioElement.play();
        this.isRecording = true;
        this.processAudio();
        
        this.audioElement.onended = () => {
            this.stop();
            if (this.onEndedCallback) this.onEndedCallback();
        };
        
        return true;
    }

    async sendToBackend(audioBlob) {
        const formData = new FormData();
        // The backend uses soundfile, which can figure out webm/wav/mp3 containers automatically
        formData.append('audio', audioBlob, 'audio_chunk.wav');
        
        try {
            const response = await fetch('http://localhost:5000/analyze', {
                method: 'POST',
                body: formData
            });
            
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            const data = await response.json();
            if (data.error && this.onAnalysisError) {
                this.onAnalysisError(data.error);
            } else if (this.onAnalysisResult) {
                this.onAnalysisResult(data);
            }
        } catch (err) {
            console.error("Backend Error:", err);
            if (this.onAnalysisError) {
                this.onAnalysisError("Cannot connect to Python Backend. Is Flask running?");
            }
        }
    }

    stop() {
        this.isRecording = false;
        
        if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
            this.mediaRecorder.stop();
        }
        
        if (this.chunkIntervalId) {
            clearInterval(this.chunkIntervalId);
            this.chunkIntervalId = null;
        }
        
        if (this.scriptNode) {
            this.scriptNode.disconnect();
            this.scriptNode = null;
        }
        
        if (this.dummyGain) {
            this.dummyGain.disconnect();
            this.dummyGain = null;
        }
        
        if (this.microphone) {
            this.microphone.disconnect();
            this.recordingStream.getTracks().forEach(track => track.stop());
            this.microphone = null;
        }
        
        if (this.audioElement) {
            this.audioElement.pause();
        }
    }

    processAudio() {
        if (!this.isRecording) return;
        
        requestAnimationFrame(() => this.processAudio());
        
        // High frequency loop strictly for UI visualization
        this.analyser.getFloatTimeDomainData(this.timeData);
        this.analyser.getByteFrequencyData(this.frequencyData);
        
        if (this.onDataAvailable) {
            this.onDataAvailable(this.timeData, this.frequencyData);
        }
    }

    floatToWavBlob(float32Array, sampleRate) {
        const numChannels = 1;
        const byteRate = sampleRate * numChannels * 2;
        const blockAlign = numChannels * 2;
        const buffer = new ArrayBuffer(44 + float32Array.length * 2);
        const view = new DataView(buffer);

        // RIFF chunk descriptor
        this.writeString(view, 0, 'RIFF');
        view.setUint32(4, 36 + float32Array.length * 2, true);
        this.writeString(view, 8, 'WAVE');

        // fmt sub-chunk
        this.writeString(view, 12, 'fmt ');
        view.setUint32(16, 16, true); // Subchunk1Size
        view.setUint16(20, 1, true); // AudioFormat
        view.setUint16(22, numChannels, true); // NumChannels
        view.setUint32(24, sampleRate, true); // SampleRate
        view.setUint32(28, byteRate, true); // ByteRate
        view.setUint16(32, blockAlign, true); // BlockAlign
        view.setUint16(34, 16, true); // BitsPerSample

        // data sub-chunk
        this.writeString(view, 36, 'data');
        view.setUint32(40, float32Array.length * 2, true);

        // write PCM samples
        let offset = 44;
        for (let i = 0; i < float32Array.length; i++, offset += 2) {
            let s = Math.max(-1, Math.min(1, float32Array[i]));
            view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
        }

        return new Blob([view], { type: 'audio/wav' });
    }

    writeString(view, offset, string) {
        for (let i = 0; i < string.length; i++) {
            view.setUint8(offset + i, string.charCodeAt(i));
        }
    }
}

window.AudioProcessor = AudioProcessor;
