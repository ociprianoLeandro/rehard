"""Single-replica academic deployment: Gunicorn and periodic reservation expiry."""
import os
import signal
import subprocess
import sys
import time

def main():
    for command in ("migrate", "collectstatic"):
        subprocess.run([sys.executable, "manage.py", command, "--noinput"], check=True)
    stopping = False

    def stop(_signum, _frame):
        nonlocal stopping
        stopping = True

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    server = subprocess.Popen([
        "gunicorn", "config.wsgi:application",
        "--bind", "0.0.0.0:" + os.getenv("PORT", "8000"),
        "--workers", "1", "--threads", "2", "--timeout", "60",
    ])
    expiry = None
    next_run = time.monotonic()
    expiry_deadline = 0
    try:
        while not stopping and server.poll() is None:
            now = time.monotonic()
            if expiry is not None:
                result = expiry.poll()
                if result is None and now >= expiry_deadline:
                    expiry.kill()
                    result = expiry.wait()
                if result is not None:
                    if result:
                        print(f"expire_orders exited with {result}", flush=True)
                    expiry = None
            if expiry is None and now >= next_run:
                expiry = subprocess.Popen([sys.executable, "manage.py", "expire_orders"])
                expiry_deadline = now + 45
                next_run = now + 60
            time.sleep(0.5)
        return server.returncode or 0 if stopping else (server.returncode or 1)
    finally:
        for child in (expiry, server):
            if child is not None and child.poll() is None:
                child.terminate()
                try:
                    child.wait(timeout=30)
                except subprocess.TimeoutExpired:
                    child.kill()
                    child.wait()

if __name__ == "__main__":
    sys.exit(main())
