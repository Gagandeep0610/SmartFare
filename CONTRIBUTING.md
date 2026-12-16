# Contributing to SmartFare

## Local Setup
- Frontend: cd frontend && npm install && npm run dev
- Backend: cd backend && pip install -r requirements.txt && uvicorn main:app --reload

## Quality Gates
- Frontend must pass npm run lint (0 warnings) and npm run build.
- Backend must pass python -m compileall . and pytest.
