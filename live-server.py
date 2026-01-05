# ---------------------------------------------------------------
# ANIMAL GUARD BACKEND (FINAL)
# PiCamera2 + YOLOv8 + Firebase + MJPEG
# STREAM ENDPOINT: /video/<cam_id>
# ---------------------------------------------------------------

from flask import Flask, Response, request, jsonify
from picamera2 import Picamera2
import cv2, threading, time
from ultralytics import YOLO
from datetime import datetime
import firebase_admin
from firebase_admin import credentials, db

# ---------------- CONFIG ----------------
MODEL_PATH = "/home/quantumx/animal-guard-electron/best.pt"
SERVICE_KEY = "/home/quantumx/animal-guard-electron/backend/serviceAccountKey.json"

RESOLUTION = (640, 480)
STREAM_FPS = 15
FIREBASE_INTERVAL = 1.0
PI_CAM_ID = "CAMERA_PI_01"

# ---------------- FIREBASE ----------------
cred = credentials.Certificate(SERVICE_KEY)
if not firebase_admin._apps:
    firebase_admin.initialize_app(
        cred,
        {"databaseURL": "https://animal-detection-d1e6b-default-rtdb.asia-southeast1.firebasedatabase.app/"}
    )

# ---------------- YOLO ----------------
print("💚 Loading YOLO...")
model = YOLO(MODEL_PATH)
print("💚 YOLO ready")

# ---------------- APP ----------------
app = Flask(__name__)
frames = {}
last_push = {}



# ---------------- YOLO PROCESS ----------------
def run_yolo(cam_id, frame):
    now = time.time()
    results = model(frame, verbose=False)

    if not results or results[0].boxes is None:
        return frame

    detected = []

    for box in results[0].boxes:
        # Bounding box
        x1, y1, x2, y2 = map(int, box.xyxy[0])

        # Class + confidence
        cls_id = int(box.cls[0])
        conf = float(box.conf[0])
        label = model.names[cls_id].lower()

        detected.append(label)

        # 🎯 DRAW BOX
        cv2.rectangle(
            frame,
            (x1, y1),
            (x2, y2),
            (0, 255, 0),
            2
        )

        # 🎯 DRAW LABEL BACKGROUND
        text = f"{label} {conf:.2f}"
        (tw, th), _ = cv2.getTextSize(
            text,
            cv2.FONT_HERSHEY_SIMPLEX,
            0.6,
            2
        )

        cv2.rectangle(
            frame,
            (x1, y1 - th - 8),
            (x1 + tw + 6, y1),
            (0, 255, 0),
            -1
        )

        # 🎯 DRAW LABEL TEXT
        cv2.putText(
            frame,
            text,
            (x1 + 3, y1 - 4),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.6,
            (0, 0, 0),
            2
        )

    # 🔥 Firebase update (rate-limited)
    if detected and now - last_push.get(cam_id, 0) > FIREBASE_INTERVAL:
        db.reference(f"detections/{cam_id}").set({
            "animal_detected": detected,
            "time": datetime.now().isoformat()
        })
        last_push[cam_id] = now

    return frame


# ---------------- PI CAMERA ----------------
def start_pi_camera():
    cam_id = PI_CAM_ID

    picam2 = Picamera2(camera_num=0)
    picam2.configure(
        picam2.create_video_configuration(
            main={"size": RESOLUTION, "format": "RGB888"}
        )
    )
    picam2.start()

    frames[cam_id] = None

    def loop():
        while True:
            # 1️⃣ Capture from camera (RGB)
            raw_rgb = picam2.capture_array()

            # 2️⃣ Convert ONLY for OpenCV / YOLO
            yolo_bgr = cv2.cvtColor(raw_rgb, cv2.COLOR_RGB2BGR)

            # 3️⃣ Run YOLO on BGR
            yolo_out = run_yolo(cam_id, yolo_bgr.copy())

            # 4️⃣ Stream BGR (correct for JPEG + browser)
            frames[cam_id] = raw_rgb

            time.sleep(1 / STREAM_FPS)

    threading.Thread(target=loop, daemon=True).start()



# ---------------- STREAM ----------------
@app.route("/video/<cam_id>")
def video(cam_id):
    def gen():
        while True:
            frame = frames.get(cam_id)
            if frame is not None:
                _, buf = cv2.imencode(
                    ".jpg", frame,
                    [cv2.IMWRITE_JPEG_QUALITY, 85, cv2.IMWRITE_JPEG_OPTIMIZE, 1]
                )
                yield (b"--frame\r\n"
                       b"Content-Type: image/jpeg\r\n\r\n" +
                       buf.tobytes() + b"\r\n")
            time.sleep(0.03)
    return Response(gen(), mimetype="multipart/x-mixed-replace; boundary=frame")

# ---------------- MAIN ----------------
if __name__ == "__main__":
    start_pi_camera()
    print("💚 Backend running")
    print("👉 http://10.113.156.217:5000/video/CAMERA_PI_01")
    app.run(host="0.0.0.0", port=5000, threaded=True)
