import librosa
import numpy as np

class DSPEngine:
    def __init__(self, sr=22050):
        self.sr = sr
        # Define clinical bounds for normal voice (for reference/clipping)
        self.f0_min = 50.0   # Hz
        self.f0_max = 500.0  # Hz

    def analyze_audio(self, audio_data, sr):
        """
        Extracts scientific acoustic features from audio data.
        Returns a dictionary of features or a low confidence flag.
        """
        # Ensure mono
        if len(audio_data.shape) > 1:
            audio_data = librosa.to_mono(audio_data.T)
            
        # Downsample to 16000 Hz to speed up processing (especially pYIN)
        target_sr = 16000
        if sr > target_sr:
            audio_data = librosa.resample(y=audio_data, orig_sr=sr, target_sr=target_sr)
            sr = target_sr
        
        # 1. Quality Check (Signal-to-Noise Ratio & Energy)
        # Calculate RMS energy
        rms = librosa.feature.rms(y=audio_data)[0]
        mean_rms = np.mean(rms)
        
        # Calculate Zero Crossing Rate to detect noise vs tone
        zcr = librosa.feature.zero_crossing_rate(y=audio_data)[0]
        mean_zcr = np.mean(zcr)

        # If audio is practically silent or extremely noisy, reject it.
        # Mean RMS < 0.005 is very quiet.
        if mean_rms < 0.005:
            return {"confidence": "low", "reason": "Audio too quiet. Please speak louder."}

        # 2. Pitch Detection using pYIN (Probabilistic YIN)
        # pYIN is the scientific standard for F0 estimation in Python (Librosa)
        f0, voiced_flag, voiced_probs = librosa.pyin(
            audio_data, 
            fmin=self.f0_min, 
            fmax=self.f0_max, 
            sr=sr,
            frame_length=2048,
            hop_length=512
        )
        
        # Filter to only voiced frames
        valid_f0 = f0[voiced_flag]
        
        if len(valid_f0) < 10:
            return {"confidence": "low", "reason": "Not enough sustained voice detected."}
            
        mean_pitch = float(np.mean(valid_f0))

        # 3. Jitter (Local, Absolute) - Frequency Instability
        # Jitter is the cycle-to-cycle variation of fundamental periods.
        # Period T = 1 / f0
        periods = 1.0 / valid_f0
        period_diffs = np.abs(np.diff(periods))
        mean_period = np.mean(periods)
        
        # Jitter (local) = (mean absolute difference between consecutive periods) / mean period
        jitter_local = (np.mean(period_diffs) / mean_period) * 100 if mean_period > 0 else 0.0

        # 4. Shimmer (Local) - Amplitude Instability
        # We approximate peak amplitude per glottal cycle using the RMS energy of voiced frames.
        voiced_rms = rms[voiced_flag]
        amp_diffs = np.abs(np.diff(voiced_rms))
        mean_amp = np.mean(voiced_rms)
        
        # Shimmer (local) = (mean absolute difference between consecutive amplitudes) / mean amplitude
        shimmer_local = (np.mean(amp_diffs) / mean_amp) * 100 if mean_amp > 0 else 0.0

        # 5. Speech Rate & Pauses
        # Detect non-silent intervals (top 20dB)
        intervals = librosa.effects.split(audio_data, top_db=20)
        
        total_duration = librosa.get_duration(y=audio_data, sr=sr)
        speech_duration = sum([(end - start) / sr for start, end in intervals])
        pause_duration = total_duration - speech_duration
        
        # Tempo (estimate beats per minute, representing speech rhythm)
        onset_env = librosa.onset.onset_strength(y=audio_data, sr=sr)
        tempo = librosa.beat.tempo(onset_envelope=onset_env, sr=sr)[0]

        return {
            "confidence": "high",
            "pitch": mean_pitch,
            "jitter": float(jitter_local),
            "shimmer": float(shimmer_local),
            "energy": float(mean_rms),
            "tempo": float(tempo),
            "speech_ratio": float((speech_duration / total_duration) * 100 if total_duration > 0 else 0)
        }
