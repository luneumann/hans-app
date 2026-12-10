import { useState } from "react";
import { View } from "react-native";
import Svg, { Circle, G, Line, Path, Text as SvgText } from "react-native-svg";
import { num, pointTime, spoken, value } from "@/lib/format";
import { nearest, segments, xTicks, yScale, type Point, type Range } from "@/lib/history";
import type { Metric } from "@/lib/readings";
import { color, font, space } from "@/lib/theme";
import { Text } from "./ui";

const H = 220, LEFT = 40, RIGHT = 10, TOP = 10, BOTTOM = 26;

/** Verlaufslinie. Finger auflegen zeigt Wert und Uhrzeit, Messlücken bleiben offen. */
export function Chart({ points, maxGap, metric, range, from, to }: {
  points: Point[]; maxGap: number; metric: Metric; range: Range; from: number; to: number;
}) {
  const [w, setW] = useState(0);
  const [touch, setTouch] = useState<number | null>(null);
  const values = points.map((p) => p.v);
  const min = Math.min(...values), max = Math.max(...values);
  const y = yScale(values, metric);
  const inner = Math.max(1, w - LEFT - RIGHT);
  const px = (t: number) => LEFT + ((t - from) / (to - from)) * inner;
  const py = (v: number) => TOP + (1 - (v - y.lo) / (y.hi - y.lo)) * (H - TOP - BOTTOM);
  const hit = touch === null ? null : nearest(points, from + ((touch - LEFT) / inner) * (to - from));

  return (
    <View style={{ gap: space.s }}>
      <Text kind="small" tone={hit ? "ink" : "muted"} style={hit && { fontFamily: font.semi }}>
        {hit ? `${value(hit.v, metric)}  ${pointTime(hit.t, range)}` : `${value(min, metric)} bis ${value(max, metric)}`}
      </Text>
      <View
        style={{ height: H }}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Verlauf, ${range === "24h" ? "letzte 24 Stunden" : "letzte 7 Tage"}: niedrigster Wert ${spoken(min, metric)}, höchster ${spoken(max, metric)}.`}
        onStartShouldSetResponder={() => true}
        // Beim Blättern darf die Seite übernehmen
        onResponderTerminationRequest={() => true}
        onResponderGrant={(e) => setTouch(e.nativeEvent.locationX)}
        onResponderMove={(e) => setTouch(e.nativeEvent.locationX)}
        onResponderRelease={() => setTouch(null)}
        onResponderTerminate={() => setTouch(null)}
      >
        {w > 0 && (
          <Svg width={w} height={H} pointerEvents="none">
            {y.ticks.map((v) => (
              <G key={v}>
                <Line x1={LEFT} x2={w - RIGHT} y1={py(v)} y2={py(v)} stroke={color.line} strokeWidth={1} />
                <SvgText x={LEFT - 8} y={py(v) + 4} textAnchor="end" fontFamily={font.mono} fontSize={11} fill={color.muted}>{num(v, 0)}</SvgText>
              </G>
            ))}
            {xTicks(from, to, range).map((x) => (
              <SvgText key={x.t} x={Math.min(Math.max(px(x.t), LEFT + 6), w - RIGHT - 8)} y={H - 6} textAnchor="middle" fontFamily={font.mono} fontSize={11} fill={color.muted}>{x.text}</SvgText>
            ))}
            {segments(points, maxGap).map((seg) =>
              seg.length === 1
                ? <Circle key={seg[0].t} cx={px(seg[0].t)} cy={py(seg[0].v)} r={2} fill={color.accent} />
                : <Path key={seg[0].t} d={seg.map((p, i) => `${i ? "L" : "M"}${px(p.t).toFixed(1)} ${py(p.v).toFixed(1)}`).join("")} stroke={color.accent} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" fill="none" />,
            )}
            {hit && (
              <>
                <Line x1={px(hit.t)} x2={px(hit.t)} y1={TOP} y2={H - BOTTOM} stroke={color.muted} strokeWidth={1} />
                <Circle cx={px(hit.t)} cy={py(hit.v)} r={6} fill={color.accent} stroke={color.surface} strokeWidth={2} />
              </>
            )}
          </Svg>
        )}
      </View>
    </View>
  );
}
