import sys
import os

# Add root and backend directories to sys.path so 'app' and its submodules resolve cleanly
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BACKEND_DIR = os.path.join(ROOT_DIR, "backend")

if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from app.main import app as fastapi_app

# Smart ASGI wrapper to guarantee route matching whether Vercel retains or strips the /api prefix
async def app(scope, receive, send):
    if scope.get("type") == "http":
        path = scope.get("path", "")
        if not path.startswith("/api") and path not in ("", "/"):
            scope["path"] = "/api" + path
    await fastapi_app(scope, receive, send)
