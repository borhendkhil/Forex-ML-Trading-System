## 🚀 Quick Start

### One-Line Start
Run this in PowerShell from the root directory:
```powershell
.\run.ps1
```

### Manual Start
...

### 1. Backend (Python/FastAPI)
The backend handles data ingestion, ML model training, and risk analysis.
```bash
cd backend
python -m venv venv
.\venv\Scripts\activate  # Windows
pip install -r requirements.txt
python main.py
```
*   **API Documentation**: `http://localhost:8000/docs`
*   **Database**: `trades.db` (SQLite)

### 2. Frontend (React/Vite)
The dashboard provides visual intelligence and strategy management.
```bash
cd frontend
npm install
npm run dev
```
*   **Dashboard URL**: `http://localhost:5173/`

## 🧠 Core Intelligence
- **ML Engine**: Uses a Random Forest Classifier trained on 200 hours of historical data.
- **Risk Manager**: Automatically calculates position sizing based on a 2% risk profile.
- **Decision Engine**: Combines technical indicators (RSI, SMA) with ML probabilities.

## 🛠️ Tech Stack
- **Frontend**: React, Lucide Icons, Vanilla CSS (Glassmorphism).
- **Backend**: FastAPI, Scikit-Learn, CCXT, yFinance, SQLAlchemy.

---
**Note**: The servers are currently running in your background terminals. You can access the dashboard immediately at `http://localhost:5173/`.
