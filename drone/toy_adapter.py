"""
Toy drone adapter (EXPERIMENTAL). For drones that only give a video feed, like the Ascend ASC-2680.

It estimates the drone's track over the floor from the picture (frame-to-frame shift of the ground) and
posts it to the Spacer server as source "video-estimate" with low confidence.

It does NOT measure object heights: a single camera cannot do that reliably. Give it the height of the
thing under the drone with --height (default 0 = bare floor), or tag heights yourself later.

  pip install opencv-python-headless
  python3 drone/toy_adapter.py clip.mp4 --server http://localhost:3000 --altitude 2.0 --fov 80 --start 1.0,1.0

Video can be a file, a phone screen-mirror device index (0, 1, ...) or a stream URL. Straight-down view assumed.
Scale: metres per pixel = 2 * altitude * tan(fov / 2) / frame_width. Wrong altitude or fov = wrong distances.
"""
import argparse, json, math, sys, time, urllib.request

try:
    import cv2
except ImportError:
    sys.exit("This adapter needs OpenCV: pip install opencv-python-headless")


def m_per_px(altitude, fov_deg, width):
    return 2 * altitude * math.tan(math.radians(fov_deg) / 2) / width


def post(server, msg, key=""):
    req = urllib.request.Request(server.rstrip("/") + "/api/drone/telemetry", json.dumps(msg).encode(),
                                 {"content-type": "application/json", **({"x-api-key": key} if key else {})})
    urllib.request.urlopen(req, timeout=5).read()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video")
    ap.add_argument("--server", default="http://localhost:3000")
    ap.add_argument("--key", default="")
    ap.add_argument("--altitude", type=float, default=2.0, help="flight height in metres")
    ap.add_argument("--fov", type=float, default=80.0, help="horizontal field of view in degrees")
    ap.add_argument("--start", default="1.0,1.0", help="start x,y in metres, in the cars' map frame")
    ap.add_argument("--height", type=float, default=0.0, help="height of what is under the drone, metres")
    ap.add_argument("--every", type=int, default=3, help="send one message per N frames")
    ap.add_argument("--dry", action="store_true", help="print instead of posting")
    a = ap.parse_args()
    cap = cv2.VideoCapture(int(a.video) if a.video.isdigit() else a.video)
    x, y = (float(v) for v in a.start.split(","))
    prev, n, sent, scale = None, 0, 0, None
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        g = cv2.cvtColor(cv2.resize(frame, (320, int(frame.shape[0] * 320 / frame.shape[1]))), cv2.COLOR_BGR2GRAY)
        g = g.astype("float32")
        if scale is None:
            scale = m_per_px(a.altitude, a.fov, g.shape[1])
        if prev is not None:
            (dx, dy), resp = cv2.phaseCorrelate(prev, g)
            if resp > 0.05:  # ignore frames where no clear shift was found
                x -= dx * scale  # the picture moves opposite to the drone
                y += dy * scale  # image y points down, map y points up
        prev = g
        n += 1
        if n % a.every == 0:
            msg = {"type": "telemetry", "robot_id": "D1", "robot_type": "aerial", "source": "video-estimate",
                   "pose": {"x": round(x, 3), "y": round(y, 3), "z": a.altitude, "theta": 0},
                   "height_below": a.height, "confidence": 0.5}
            if a.dry:
                print(json.dumps(msg))
            else:
                post(a.server, msg, a.key)
            sent += 1
    print(f"frames {n}, messages {sent}, metres per pixel {scale}", file=sys.stderr)


if __name__ == "__main__":
    main()
