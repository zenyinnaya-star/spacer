"""Send one wall-segment observation to a running Spacer server. Usage: python3 send_observation.py [base_url] [api_key]"""
import json, sys, urllib.request
base = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
key = sys.argv[2] if len(sys.argv) > 2 else None
body = {"v": 1, "source_id": "py-demo", "source_type": "phone-lidar", "kind": "wall_segments", "sigma_mm": 30,
        "segments": [{"x1": 0.5, "y1": 0.5, "x2": 3.5, "y2": 0.5}, {"x1": 3.5, "y1": 0.5, "x2": 3.5, "y2": 2.0}]}
headers = {"content-type": "application/json"}
if key: headers["x-api-key"] = key
req = urllib.request.Request(base + "/api/observations", json.dumps(body).encode(), headers)
print(urllib.request.urlopen(req).read().decode())
