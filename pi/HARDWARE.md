# Spacer car — ABRA kit hardware build (per car)

Parts from ONE ABRA PI4B-DEV-KIT per car (you have two kits = two cars, zero orders): 2x 28BYJ-48 stepper + 2x ULN2003 driver board, 1x SG90 servo, 1x HC-SR04, 1k + 2k resistors, 100uF caps, breadboard, jumpers, Pi GPIO cobbler. Cardboard chassis, plastic/tape wheels, bottle-cap caster.

## Wiring (BCM GPIO numbers; physical pin in parens)

| Function          | Pi pin                  | To                                                      |
| ----------------- | ----------------------- | ------------------------------------------------------- |
| Stepper LEFT IN1  | GPIO17 (11)             | ULN2003 #1 IN1                                          |
| Stepper LEFT IN2  | GPIO27 (13)             | ULN2003 #1 IN2                                          |
| Stepper LEFT IN3  | GPIO22 (15)             | ULN2003 #1 IN3                                          |
| Stepper LEFT IN4  | GPIO5 (29)              | ULN2003 #1 IN4                                          |
| Stepper RIGHT IN1 | GPIO6 (31)              | ULN2003 #2 IN1                                          |
| Stepper RIGHT IN2 | GPIO13 (33)             | ULN2003 #2 IN2                                          |
| Stepper RIGHT IN3 | GPIO19 (35)             | ULN2003 #2 IN3                                          |
| Stepper RIGHT IN4 | GPIO26 (37)             | ULN2003 #2 IN4                                          |
| HC-SR04 TRIG      | GPIO23 (16)             | TRIG (direct, 3.3V ok)                                  |
| HC-SR04 ECHO      | GPIO24 (18)             | ECHO via divider: ECHO->1k->GPIO24->2k->GND (5V->3.33V) |
| SG90 signal       | GPIO12 (32)             | orange/yellow signal wire                               |
| HC-SR04 VCC       | 5V (2)                  | red                                                     |
| HC-SR04 GND       | GND (6)                 | black                                                   |
| SG90 power        | motor 5V rail           | red; GND brown to motor rail                            |
| ULN2003 #1/#2 +5V | motor 5V rail           | NOT the Pi 5V                                           |
| ULN2003 #1/#2 GND | motor rail GND + Pi GND | COMMON GROUND mandatory                                 |

Stepper motor 5-wire plug goes straight into each ULN2003 board's white socket. 100uF cap across each ULN2003 +5V/GND and across servo power (kit has 2x 100uF; add more if handy). Remove the ULN2003 power jumper only if you want to cut motor power separately.

## Power rails (README rule: motors own battery, Pi own 5V)

- Pi: Apple 67W USB-C brick (5.2V/3A profile — valid Pi 4 supply) or Mac TB4 port (~2.4-3A, bench-OK headless). Official 5V/3A adapter also fine if found.
- Motors: kit PSM-297 is MB102-class, **<700mA TOTAL (not per rail)**, USB 5V input = unregulated passthrough. Two steppers worst ~400mA fits ONE module; servo stall 750mA does NOT fit alongside them. **Use PSM-297 #1 for both steppers, PSM-297 #2 (second kit) for the servo**, each from its own 5V USB charger (>=1A). NEVER 9V battery (regulator cooks: ~1.2W at 330mA) and NEVER 4xAA via barrel (below AMS1117 dropout, no holder in kit). Jumpers BOTH sides = 5V.
- Tie all GNDs: Pi GND — PSM#1 − — PSM#2 − — servo brown — HC-SR04 GND (one short thick jumper chain). Without common ground the GPIO signals float. 100uF across each ULN2003 +5V/GND (stripe to GND); servo cap borrows car2's spare 100uF or a 10uF.
- Untethered demo gap: needs a USB-C PD bank >=5V/3A for the Pi + 5V banks for the motor rails — nothing on hand verified yet. Bench works fully tethered.

## Chassis

- Cardboard base ~15x12 cm. Two steppers at the rear, shafts out the sides, wheels on the 5mm D-shafts (cut plastic circles ~6 cm, tape rim for grip, hot-glue hub onto the flat). D-flat stops slip.
- Front: bottle-cap or marble caster (free-swiveling). Differential drive = no steering linkage needed.
- SG90 mounted front-center, horn up, HC-SR04 glued to the horn so it pans left/right. Sensor ~5 cm above base.
- Pi + breadboard on top, CG low, jumpers strain-relieved (tape). Track width (wheel center-to-center) ~12 cm: MEASURE it and set TRACK_W in car_client.py. Measure wheel diameter and set WHEEL_D.

## Pi setup (car1 already provisioned; car2 after unlock)

config.txt append (then reboot):

    dtparam=audio=off
    dtoverlay=pwm,pin=12,func=4

Single channel ONLY. Do NOT use `pwm-2chan,pin2=13` — it claims GPIO13 which is stepperR IN2, and the client crashes with EBUSY at import. `audio=off` only kills the 3.5mm jack (HDMI audio unaffected) and guarantees pwmchip0 numbering.

sysfs PWM access for ubuntu — GROUP=/MODE= udev keys DO NOT WORK on sysfs-only devices (no devnode). Verified working on car1: `pi/pwm-perms.sh` installed to `/usr/local/sbin/pwm-perms.sh` (chgrp gpio + chmod 0770 dirs / g+w files, idempotent), triggered by `/etc/udev/rules.d/99-pwm.rules`:

    SUBSYSTEM=="pwm", RUN+="/usr/local/sbin/pwm-perms.sh"
    ACTION=="add", SUBSYSTEM=="pwm", KERNEL=="pwm[0-9]*", RUN+="/usr/local/sbin/pwm-perms.sh"

First line fires at boot (pwmchip), second on every export uevent (pwm0 files). Acceptance test = unprivileged `echo 0 > export` + period/duty/enable writes as ubuntu — VERIFIED on car1 across reboot. Dirs need g+x to traverse (0770, not 0660).

gpiochip0 is already root:dialout 0660 and ubuntu is in dialout+gpio — no extra rule needed.

## Run

    # on the Mac:
    cd /Users/yuki/Documents/spacer && npm start        # http://10.0.0.207:3000/dashboard.html

    # on the car (scp pi/car_client.py first):
    python3 car_client.py        # BENCH=True: servo sweep + ranges + wheels test, then exits
    # edit BENCH=False, CAR_ID=R1 (R2 on car2), then:
    python3 car_client.py        # full exploration: scans, posts, follows server targets

## Calibration (MANDATORY before the floor run — 1% L/R wheel mismatch = 9.5° heading + 17cm lateral per 2m)

Order matters; each step feeds the next. All with the car FULLY LOADED (Pi, servo, sensor mounted — tape compresses under weight).

1. **Steps/rev sanity:** mark wheel + fixed pointer, command exactly STEPS_PER_REV half-steps, verify mark returns within ~±5°. If it walks, phase sequence/count is wrong — fix first.
2. **Common diameter:** 3× straight 1m runs (both wheels same rate, against a straight edge). `WHEEL_D *= measured/1.0`, average. Spread >5mm = slip — fix tape/floor first. This one knob absorbs gear-ratio error + tape thickness + compression.
3. **L/R match:** drive 2m along a taped line, measure lateral drift e. `ε ≈ 2·TRACK_W·e/s²`. Set `TRIM_R = 1−ε/2` (or `TRIM_L = 1+ε/2`) in car_client.py — the trim knobs exist in the config block and scale each wheel's odometry+drive. Target e ≤ 3cm/2m. Same tape, same wrap count, same tension on both wheels is the real fix.
4. **Track width:** command 3 full spins (3 × TRACK_W·STEPS_PER_REV/WHEEL_D opposite-signed steps), measure actual rotation with floor protractor; `TRACK_W *= commanded/measured`. Accept ±2°/turn. CW vs CCW difference/2 = gearbox backlash.
5. **End-to-end:** 2m out-and-back to start mark; final error ≤5cm + heading ≤5° = pass for the "few centimeters" claim. Log numbers in WORK.md.

Note: phantom odometry (a stalled wheel keeps counting commanded steps) defeats stuck detection — keep STOP_MM=120 pre-contact stopping and wide corridors (≥20cm, ideally 30cm). Heading error dominates: at 2m range, 3° heading error misplaces a wall echo by 10cm.

Calibrate odometry: BENCH drive, measure actual distance vs get_pose(), adjust WHEEL_D. True gearbox ratio is 63.68395:1 → **4076 half-steps/rev** (not nominal 4096); STEPS_PER_REV=4076 in the client (±1.25% per unit, some clones are exact 64:1 — calibrate each car with 10 revs). Servo uses SOFT pulse limits 800–2200µs so the full ±60° scan fits (833–2167µs at the code's 11.11µs/deg = 0.5–2.5ms/180° clone mapping) with margin to typical SG90 hard stops; narrow 1–2ms units are 5.56µs/deg — bench-calibrate all 5 angles with a protractor so REPORTED angles match PHYSICAL (clipped beams silently corrupt the map). Never let it buzz at an endpoint. Scan is serpentine (direction alternates, no 120° wrap) and PWM stays enabled between scans (~10mA hold keeps the sensor rigid); it is disabled only at exit. Run with SYSTEM python3 (apt python3-libgpiod is a C extension for it — conda/venv won't import it; never pip install libgpiod, PyPI ships the incompatible v2 API). Server picks frontiers and spreads the two cars apart automatically; dashboard shows the live map.
