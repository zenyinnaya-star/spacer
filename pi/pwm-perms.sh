#!/bin/bash
# Spacer PWM permissions: sysfs-only devices need RUN-based fixes; re-applies at boot AND on every export uevent.
# Dirs need g+rx (traverse), files g+w; group gpio. Idempotent.
for d in /sys/class/pwm/pwmchip*; do
	[ -e "$d" ] || continue
	chgrp gpio "$d"
	chmod 0770 "$d"
	for f in export unexport npwm; do
		[ -e "$d/$f" ] && chgrp gpio "$d/$f" && chmod g+w "$d/$f"
	done
	for c in "$d"/pwm[0-9]*; do
		[ -e "$c" ] || continue
		chgrp gpio "$c"
		chmod 0770 "$c"
		for f in period duty_cycle enable polarity; do
			[ -e "$c/$f" ] && chgrp gpio "$c/$f" && chmod g+w "$c/$f"
		done
	done
done
