/**
 * uiRenderer.js
 * Handles all canvas drawing (waveform, spectrogram)
 * and UI element updates (gauges, metrics, charts).
 */

class UIRenderer {
    constructor() {
        this.waveCanvas = document.getElementById('waveform-canvas');
        this.waveCtx = this.waveCanvas.getContext('2d');
        
        this.specCanvas = document.getElementById('spectrogram-canvas');
        this.specCtx = this.specCanvas.getContext('2d');
        
        this.resizeCanvases();
        window.addEventListener('resize', () => this.resizeCanvases());

        this.initChart();
        this.colorScale = this.createColorMap();
    }

    resizeCanvases() {
        const setCanvasSize = (canvas) => {
            const rect = canvas.parentElement.getBoundingClientRect();
            canvas.width = rect.width;
            canvas.height = rect.height - 40; 
        };
        if(this.waveCanvas) setCanvasSize(this.waveCanvas);
        if(this.specCanvas) setCanvasSize(this.specCanvas);
    }

    createColorMap() {
        let canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 1;
        let ctx = canvas.getContext('2d');
        
        let gradient = ctx.createLinearGradient(0, 0, 256, 0);
        gradient.addColorStop(0, '#000000'); 
        gradient.addColorStop(0.2, '#0f0026'); 
        gradient.addColorStop(0.5, '#bc13fe'); 
        gradient.addColorStop(0.8, '#00f3ff'); 
        gradient.addColorStop(1, '#ffffff'); 
        
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 256, 1);
        return ctx.getImageData(0, 0, 256, 1).data;
    }

    drawWaveform(timeData) {
        if(!this.waveCtx) return;
        
        const width = this.waveCanvas.width;
        const height = this.waveCanvas.height;
        const ctx = this.waveCtx;
        
        ctx.fillStyle = 'rgba(7, 7, 14, 0.5)';
        ctx.fillRect(0, 0, width, height);

        ctx.lineWidth = 2;
        ctx.strokeStyle = '#00f3ff';
        ctx.beginPath();

        const sliceWidth = width / timeData.length;
        let x = 0;

        for (let i = 0; i < timeData.length; i++) {
            const v = timeData[i];
            const y = (v * height / 2) + (height / 2);

            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
            x += sliceWidth;
        }

        ctx.lineTo(width, height / 2);
        ctx.stroke();
    }

    drawSpectrogram(frequencyData) {
        if(!this.specCtx) return;

        const width = this.specCanvas.width;
        const height = this.specCanvas.height;
        const ctx = this.specCtx;

        let imgData = ctx.getImageData(2, 0, width - 2, height);
        ctx.putImageData(imgData, 0, 0);

        const colWidth = 2;
        const numBins = frequencyData.length;
        const maxDrawBins = Math.floor(numBins / 2); 
        
        for (let i = 0; i < maxDrawBins; i++) {
            let value = frequencyData[i];
            let colorIndex = value * 4; 
            let r = this.colorScale[colorIndex];
            let g = this.colorScale[colorIndex + 1];
            let b = this.colorScale[colorIndex + 2];
            
            ctx.fillStyle = `rgb(${r},${g},${b})`;
            let y = height - (i * height / maxDrawBins);
            let h = height / maxDrawBins;
            ctx.fillRect(width - colWidth, y - h, colWidth, h);
        }
    }

    initChart() {
        const ctx = document.getElementById('metrics-chart').getContext('2d');
        this.chart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: Array(20).fill(''),
                datasets: [
                    {
                        label: 'Jitter (%)',
                        data: Array(20).fill(0),
                        borderColor: '#bc13fe',
                        backgroundColor: 'rgba(188, 19, 254, 0.1)',
                        borderWidth: 2,
                        tension: 0.4,
                        fill: true
                    },
                    {
                        label: 'Shimmer (%)',
                        data: Array(20).fill(0),
                        borderColor: '#00f3ff',
                        backgroundColor: 'rgba(0, 243, 255, 0.1)',
                        borderWidth: 2,
                        tension: 0.4,
                        fill: true
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: true, // Re-enable animation for chunk updates
                scales: {
                    x: { display: false },
                    y: {
                        display: true,
                        min: 0,
                        max: 10,
                        grid: { color: 'rgba(255,255,255,0.05)' },
                        ticks: { color: '#8a8a9d' }
                    }
                },
                plugins: {
                    legend: { labels: { color: '#e0e0e0' } }
                }
            }
        });
    }

    updateChart(jitter, shimmer) {
        if(!this.chart) return;
        
        const data = this.chart.data;
        
        data.datasets[0].data.push(jitter);
        data.datasets[0].data.shift();
        
        data.datasets[1].data.push(shimmer);
        data.datasets[1].data.shift();
        
        let maxVal = Math.max(...data.datasets[0].data, ...data.datasets[1].data);
        if (maxVal > 10) {
            this.chart.options.scales.y.max = maxVal + 2;
        } else {
            this.chart.options.scales.y.max = 10;
        }
        
        this.chart.update();
    }

    updateMetrics(metrics) {
        document.getElementById('jitter-val').innerText = metrics.jitter.toFixed(2) + '%';
        document.getElementById('shimmer-val').innerText = metrics.shimmer.toFixed(2) + '%';
        document.getElementById('pitch-val').innerText = Math.round(metrics.pitch) + ' Hz';
        
        // Changed Energy to Speech Ratio for the scientific version
        const energyCard = document.getElementById('energy-val').parentElement.querySelector('h3');
        if (energyCard.innerText !== "Speech Ratio") {
            energyCard.innerText = "Speech Ratio";
        }
        document.getElementById('energy-val').innerText = metrics.speech_ratio.toFixed(1) + '%';
    }

    setLowConfidenceState(classification) {
        // Gray out metrics
        document.getElementById('jitter-val').innerText = '--';
        document.getElementById('shimmer-val').innerText = '--';
        document.getElementById('pitch-val').innerText = '--';
        document.getElementById('energy-val').innerText = '--';
        
        const gaugePath = document.getElementById('stress-gauge-path');
        const percentageText = document.getElementById('stress-percentage');
        const labelText = document.getElementById('stress-label');
        const emotionText = document.getElementById('emotion-text');
        
        gaugePath.setAttribute('stroke-dasharray', `0, 100`);
        gaugePath.style.stroke = '#8a8a9d';
        
        percentageText.textContent = `N/A`;
        percentageText.style.fill = '#8a8a9d';
        
        labelText.textContent = classification.label;
        emotionText.textContent = classification.state;
        emotionText.style.color = '#8a8a9d';
        emotionText.style.textShadow = 'none';
        
        this.updateSuggestions(classification);
    }

    updateStressGauge(classification) {
        const gaugePath = document.getElementById('stress-gauge-path');
        const percentageText = document.getElementById('stress-percentage');
        const labelText = document.getElementById('stress-label');
        const emotionText = document.getElementById('emotion-text');
        
        gaugePath.setAttribute('stroke-dasharray', `${classification.score}, 100`);
        percentageText.textContent = `${classification.score}%`;
        percentageText.style.fill = 'var(--text-main)';
        labelText.textContent = classification.label;
        emotionText.textContent = classification.state;
        
        let color = '#00f3ff'; 
        if (classification.score >= 75) {
            color = '#ff2a2a'; 
            emotionText.style.color = '#ff2a2a';
            emotionText.style.textShadow = '0 0 8px rgba(255, 42, 42, 0.5)';
        } else if (classification.score >= 50) {
            color = '#ffeb3b'; 
            emotionText.style.color = '#ffeb3b';
            emotionText.style.textShadow = '0 0 8px rgba(255, 235, 59, 0.5)';
        } else if (classification.score >= 25) {
            color = '#bc13fe'; 
            emotionText.style.color = '#bc13fe';
            emotionText.style.textShadow = '0 0 8px rgba(188, 19, 254, 0.5)';
        } else {
            emotionText.style.color = '#00f3ff';
            emotionText.style.textShadow = '0 0 8px rgba(0, 243, 255, 0.5)';
        }
        
        gaugePath.style.stroke = color;
    }

    updateSuggestions(classification) {
        const list = document.getElementById('suggestion-list');
        list.innerHTML = '';
        
        if (classification.suggestions && classification.suggestions.length > 0) {
            classification.suggestions.forEach(s => {
                let li = document.createElement('li');
                li.textContent = s;
                list.appendChild(li);
            });
        }
    }

    addHistoryItem(classification) {
        const list = document.getElementById('history-list');
        const li = document.createElement('li');
        li.className = 'history-item';
        
        const now = new Date();
        const timeStr = `${now.getHours()}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;
        
        let color = '#8a8a9d';
        if (classification.score > 0) {
            color = '#00f3ff';
            if (classification.score >= 75) color = '#ff2a2a';
            else if (classification.score >= 50) color = '#ffeb3b';
            else if (classification.score >= 25) color = '#bc13fe';
        }
        
        let scoreText = classification.score > 0 ? `${classification.score}%` : 'N/A';
        
        li.innerHTML = `
            <span class="history-time">[${timeStr}]</span>
            <span>Stress: ${scoreText}</span>
            <span class="history-result" style="color: ${color}">${classification.label}</span>
        `;
        
        list.insertBefore(li, list.firstChild);
        
        if (list.children.length > 20) {
            list.removeChild(list.lastChild);
        }
    }
}

window.UIRenderer = UIRenderer;
