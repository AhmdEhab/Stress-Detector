import os
from flask import Flask, request, jsonify
from flask_cors import CORS
import soundfile as sf
import io

from dsp_engine import DSPEngine
from classifier import StressClassifier

app = Flask(__name__)
CORS(app) # Enable CORS for all routes so the frontend can hit it

dsp = DSPEngine()
classifier = StressClassifier()

@app.route('/analyze', methods=['POST'])
def analyze_audio():
    if 'audio' not in request.files:
        return jsonify({"error": "No audio file provided"}), 400
        
    file = request.files['audio']
    
    try:
        # Read the audio bytes directly into a numpy array using soundfile
        audio_bytes = file.read()
        audio_data, sr = sf.read(io.BytesIO(audio_bytes))
        
        # 1. Extract scientific features
        metrics = dsp.analyze_audio(audio_data, sr)
        
        # 2. Classify based on clinical thresholds
        classification = classifier.classify(metrics)
        
        # Combine results
        response = {
            "metrics": metrics,
            "classification": classification
        }
        
        return jsonify(response)
        
    except Exception as e:
        print(f"Error processing audio: {e}")
        return jsonify({"error": str(e)}), 500

if __name__ == '__main__':
    print("Starting Scientific Voice Stress Detector Backend...")
    app.run(host='0.0.0.0', port=5000, debug=True)
