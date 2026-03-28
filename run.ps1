# Smart Trading Assistant Launcher

Write-Host "Starting services..."

# Start Backend
Start-Process powershell.exe "-NoExit -Command 'cd backend; .\venv\Scripts\activate; python main.py'"

# Start Frontend
Start-Process powershell.exe "-NoExit -Command 'cd frontend; npm run dev'"

Write-Host "Done! Check the new windows."
Write-Host "API: http://localhost:8000/docs"
Write-Host "UI: http://localhost:5173/"
