import React, { useEffect, useRef, useState } from 'react';
import { Text, type TextStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

/** Counts from the previous value to `value` (ease-out, ~450 ms). Integers only. */
export function AnimatedNumber({
  value,
  style,
  format = (n) => n.toLocaleString('de-DE'),
  duration = 450,
}: {
  value: number;
  style?: TextStyle | TextStyle[];
  format?: (n: number) => string;
  duration?: number;
}) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const cur = useRef(value);
  useEffect(() => {
    if (reduce) {
      from.current = value;
      cur.current = value;
      return;
    }
    const start = Date.now();
    const a = from.current;
    let raf = 0;
    const step = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const n = Math.round(a + (value - a) * eased);
      cur.current = n;
      setShown(n);
      if (t < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      from.current = cur.current;
    };
  }, [value, duration, reduce]);
  return <Text style={style}>{format(reduce ? value : shown)}</Text>;
}
