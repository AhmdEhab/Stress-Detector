/**
 * app.js
 * Main controller. Wires up the UIRenderer and AudioProcessor (which now hits the Python API).
 */

document.addEventListener('DOMContentLoaded', () => {
    const audioProcessor = new window.AudioProcessor();
    const uiRenderer = new window.UIRenderer();
    
    // UI Elements
    const btnMic = document.getElementById('btn-mic');
    const btnStop = document.getElementById('btn-stop');
    const fileUpload = document.getElementById('audio-upload');
    const btnReport = document.getElementById('btn-report');
    const statusIndicator = document.querySelector('.status-indicator');
    
    // --- High-Frequency Loop (Strictly Visual) ---
    audioProcessor.onDataAvailable = (timeData, frequencyData) => {
        uiRenderer.drawWaveform(timeData);
        uiRenderer.drawSpectrogram(frequencyData);
    };

    // --- Low-Frequency Scientific Results (From Python Backend) ---
    audioProcessor.onAnalysisResult = (data) => {
        const metrics = data.metrics;
        const classification = data.classification;

        if (metrics.confidence === "low") {
            // Tell the UI to show a low confidence state
            uiRenderer.setLowConfidenceState(classification);
            return;
        }

        // 1. Update Metrics UI with rigorous scientific values
        uiRenderer.updateMetrics(metrics);
        
        // 2. Update Gauge
        uiRenderer.updateStressGauge(classification);
        
        // 3. Update AI Diagnostics
        uiRenderer.updateSuggestions(classification);
        
        // 4. Update Chart
        uiRenderer.updateChart(metrics.jitter, metrics.shimmer);
        
        // 5. Add to history
        uiRenderer.addHistoryItem(classification);
    };

    audioProcessor.onAnalysisError = (errMsg) => {
        console.error(errMsg);
        uiRenderer.setLowConfidenceState({
            score: 0,
            label: "API Error",
            state: "Offline",
            suggestions: ["Could not connect to Python Backend.", "Ensure Flask is running on port 5000."]
        });
        statusIndicator.textContent = 'API OFFLINE';
        statusIndicator.style.color = '#ff2a2a';
    };

    // --- Event Listeners ---
    
    const setUIStateRecording = () => {
        btnMic.disabled = true;
        btnStop.disabled = false;
        fileUpload.disabled = true;
        statusIndicator.classList.add('online');
        statusIndicator.textContent = 'ANALYZING (SCIENTIFIC)';
        statusIndicator.style.color = '#00f3ff';
        statusIndicator.style.textShadow = '0 0 5px #00f3ff';
    };
    
    const setUIStateStopped = () => {
        btnMic.disabled = false;
        btnStop.disabled = true;
        fileUpload.disabled = false;
        statusIndicator.textContent = 'STANDBY';
        statusIndicator.style.color = '#8a8a9d';
        statusIndicator.style.textShadow = 'none';
        
        uiRenderer.updateStressGauge({ score: 0, label: "Waiting...", state: "Neutral" });
    };

    btnMic.addEventListener('click', async () => {
        const success = await audioProcessor.startMicrophone();
        if (success) {
            setUIStateRecording();
            // Clear old suggestions
            uiRenderer.updateSuggestions({
                suggestions: ["Recording audio chunk...", "Awaiting scientific analysis from backend..."]
            });
        } else {
            alert("Could not access microphone. Please ensure permissions are granted.");
        }
    });

    fileUpload.addEventListener('change', async (e) => {
        if (e.target.files.length > 0) {
            const file = e.target.files[0];
            const success = await audioProcessor.startFile(file);
            if (success) {
                setUIStateRecording();
                uiRenderer.updateSuggestions({
                    suggestions: ["Processing file through Librosa...", "Awaiting scientific analysis from backend..."]
                });
            }
        }
    });

    btnStop.addEventListener('click', () => {
        audioProcessor.stop();
        setUIStateStopped();
    });
    
    audioProcessor.onEndedCallback = () => {
        setUIStateStopped();
    };

    btnReport.addEventListener('click', () => {
        alert("Scientific Report Generation\nFinal DSP parameters (Librosa pYIN Jitter/Shimmer) would be exported to PDF.");
    });
    
    // Initial State
    setUIStateStopped();
});
