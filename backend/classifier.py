class StressClassifier:
    def __init__(self):
        # Adjusted Thresholds for Continuous/Spontaneous Speech
        # (Standard MDVP thresholds are for sustained vowels like "Ahhh". 
        # Normal talking has natural intonation which increases raw jitter/shimmer)
        self.JITTER_THRESHOLD_MILD = 2.50  # %
        self.JITTER_THRESHOLD_HIGH = 5.00  # %
        
        self.SHIMMER_THRESHOLD_MILD = 8.00 # %
        self.SHIMMER_THRESHOLD_HIGH = 13.00 # %

    def classify(self, metrics):
        """
        Takes scientific acoustic features and returns a stress classification.
        """
        if metrics.get("confidence") == "low":
            return {
                "score": 0,
                "label": "Low Confidence",
                "state": "Poor Audio",
                "suggestions": [metrics.get("reason", "Please ensure clear audio.")]
            }

        jitter = metrics["jitter"]
        shimmer = metrics["shimmer"]
        speech_ratio = metrics["speech_ratio"]
        
        score = 0
        suggestions = []

        # Analyze Jitter
        if jitter > self.JITTER_THRESHOLD_HIGH:
            score += 45
            suggestions.append(f"Critical frequency variation (Jitter > {self.JITTER_THRESHOLD_HIGH}%). Indicates high vocal fold tension.")
        elif jitter > self.JITTER_THRESHOLD_MILD:
            score += 25
            suggestions.append(f"Elevated pitch instability (Jitter > {self.JITTER_THRESHOLD_MILD}%). Indicates mild cognitive load.")
        else:
            suggestions.append(f"Frequency stability is within normal ranges (<{self.JITTER_THRESHOLD_MILD}%).")

        # Analyze Shimmer
        if shimmer > self.SHIMMER_THRESHOLD_HIGH:
            score += 45
            suggestions.append(f"Critical amplitude variation (Shimmer > {self.SHIMMER_THRESHOLD_HIGH}%). Indicates significant tension.")
        elif shimmer > self.SHIMMER_THRESHOLD_MILD:
            score += 25
            suggestions.append(f"Elevated amplitude instability (Shimmer > {self.SHIMMER_THRESHOLD_MILD}%). Indicates mild stress.")
        else:
            suggestions.append(f"Amplitude stability is within normal ranges (<{self.SHIMMER_THRESHOLD_MILD}%).")
            
        # Analyze Speech Ratio (proxy for pauses/hesitation)
        if speech_ratio < 40.0:
            score += 10
            suggestions.append("High pause-to-speech ratio detected. May indicate hesitation or cognitive strain.")

        # Clamp score
        score = min(max(int(score), 0), 100)

        # Categorize
        if score < 25:
            label = "Relaxed"
            state = "Calm"
        elif score < 50:
            label = "Mild Stress"
            state = "Alert"
        elif score < 75:
            label = "Moderate Stress"
            state = "Tense"
        else:
            label = "High Stress"
            state = "Anxious"

        return {
            "score": score,
            "label": label,
            "state": state,
            "suggestions": suggestions
        }
