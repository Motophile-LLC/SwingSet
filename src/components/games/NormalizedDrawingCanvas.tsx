import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { BorderRadius, Colors } from '@/constants/theme';
import { DrawingPoint, DrawingStroke } from '@/src/types/swingset';

export const DRAWING_COLORS = [
  '#000000',
  '#FFFFFF',
  '#FF3B30',
  '#FF9500',
  '#FFCC00',
  '#34C759',
  '#007AFF',
  '#AF52DE',
] as const;

export const BRUSH_PRESETS = [
  { label: 'Fine', width: 3 },
  { label: 'Med', width: 8 },
  { label: 'Heavy', width: 18 },
] as const;

const MIN_POINT_DISTANCE = 0.004;
const MAX_STROKES = 300;
const REPLAY_DURATION_MS = 1400;
const REPLAY_TICK_MS = 30;

interface NormalizedDrawingCanvasProps {
  strokes: DrawingStroke[];
  onStrokesChange?: (strokes: DrawingStroke[]) => void;
  color?: string;
  strokeWidth?: number;
  editable?: boolean;
  style?: StyleProp<ViewStyle>;
  animatedReplay?: boolean;
  replayKey?: string | number;
  onDrawingActiveChange?: (active: boolean) => void;
  emptyPlaceholder?: string;
}

function clamp01(val: number): number {
  if (Number.isNaN(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

function round4(val: number): number {
  return Math.round(val * 10000) / 10000;
}

function pointsToSvgPath(
  points: DrawingPoint[],
  width: number,
  height: number
): string {
  if (!points || points.length === 0 || width <= 0 || height <= 0) return '';
  const startX = points[0].x * width;
  const startY = points[0].y * height;
  if (points.length === 1) {
    return `M ${startX.toFixed(2)} ${startY.toFixed(2)} L ${(startX + 0.01).toFixed(2)} ${(startY + 0.01).toFixed(2)}`;
  }
  let d = `M ${startX.toFixed(2)} ${startY.toFixed(2)}`;
  for (let i = 1; i < points.length; i++) {
    const px = points[i].x * width;
    const py = points[i].y * height;
    d += ` L ${px.toFixed(2)} ${py.toFixed(2)}`;
  }
  return d;
}

export function NormalizedDrawingCanvas({
  strokes,
  onStrokesChange,
  color = '#000000',
  strokeWidth = 8,
  editable = true,
  style,
  animatedReplay = false,
  replayKey,
  onDrawingActiveChange,
  emptyPlaceholder = '(No drawing submitted)',
}: NormalizedDrawingCanvasProps) {
  const [layout, setLayout] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [currentStroke, setCurrentStroke] = useState<DrawingPoint[] | null>(
    null
  );
  const [replayVisiblePoints, setReplayVisiblePoints] = useState<number>(
    Number.MAX_SAFE_INTEGER
  );

  // Refs prevent stale closures inside the memoized PanResponder
  const editableRef = useRef(editable);
  editableRef.current = editable;
  const colorRef = useRef(color);
  colorRef.current = color;
  const strokeWidthRef = useRef(strokeWidth);
  strokeWidthRef.current = strokeWidth;
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const onStrokesChangeRef = useRef(onStrokesChange);
  onStrokesChangeRef.current = onStrokesChange;
  const onDrawingActiveChangeRef = useRef(onDrawingActiveChange);
  onDrawingActiveChangeRef.current = onDrawingActiveChange;
  const currentStrokeRef = useRef<DrawingPoint[] | null>(null);

  // Always unlock parent ScrollView if canvas unmounts or becomes non-editable mid-stroke
  useEffect(() => {
    if (!editable) {
      currentStrokeRef.current = null;
      setCurrentStroke(null);
      onDrawingActiveChangeRef.current?.(false);
    }
  }, [editable]);

  useEffect(() => {
    return () => {
      onDrawingActiveChangeRef.current?.(false);
    };
  }, []);

  // Animated stroke-by-stroke playback for Reveal mode
  const totalPoints = useMemo(() => {
    return strokes.reduce((acc, s) => acc + (s.points?.length || 0), 0);
  }, [strokes]);

  useEffect(() => {
    if (!animatedReplay || editable || totalPoints === 0) {
      setReplayVisiblePoints(Number.MAX_SAFE_INTEGER);
      return;
    }

    setReplayVisiblePoints(1);
    const totalTicks = Math.max(1, Math.round(REPLAY_DURATION_MS / REPLAY_TICK_MS));
    const stepPerTick = Math.max(1, totalPoints / totalTicks);
    let current = 1;

    const timer = setInterval(() => {
      current += stepPerTick;
      if (current >= totalPoints) {
        setReplayVisiblePoints(Number.MAX_SAFE_INTEGER);
        clearInterval(timer);
      } else {
        setReplayVisiblePoints(Math.floor(current));
      }
    }, REPLAY_TICK_MS);

    return () => clearInterval(timer);
  }, [animatedReplay, editable, totalPoints, replayKey]);

  const commitActiveStroke = useRef(() => {
    const active = currentStrokeRef.current;
    currentStrokeRef.current = null;
    setCurrentStroke(null);
    onDrawingActiveChangeRef.current?.(false);

    if (!active || active.length === 0) return;
    const prev = strokesRef.current;
    if (prev.length >= MAX_STROKES) return;

    const nextStroke: DrawingStroke = {
      color: colorRef.current,
      strokeWidth: strokeWidthRef.current,
      points: active,
    };
    onStrokesChangeRef.current?.([...prev, nextStroke]);
  });

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => editableRef.current,
        onStartShouldSetPanResponderCapture: () => editableRef.current,
        onMoveShouldSetPanResponder: () => editableRef.current,
        onMoveShouldSetPanResponderCapture: () => editableRef.current,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          if (!editableRef.current) return;
          const { width, height } = layoutRef.current;
          if (width <= 0 || height <= 0) return;

          onDrawingActiveChangeRef.current?.(true);
          const { locationX, locationY } = evt.nativeEvent;
          const pt: DrawingPoint = {
            x: round4(clamp01(locationX / width)),
            y: round4(clamp01(locationY / height)),
          };
          currentStrokeRef.current = [pt];
          setCurrentStroke([pt]);
        },
        onPanResponderMove: (evt) => {
          if (!editableRef.current || !currentStrokeRef.current) return;
          const { width, height } = layoutRef.current;
          if (width <= 0 || height <= 0) return;

          const { locationX, locationY } = evt.nativeEvent;
          const nextPt: DrawingPoint = {
            x: round4(clamp01(locationX / width)),
            y: round4(clamp01(locationY / height)),
          };

          const arr = currentStrokeRef.current;
          const prevPt = arr[arr.length - 1];
          const dx = nextPt.x - prevPt.x;
          const dy = nextPt.y - prevPt.y;
          if (Math.hypot(dx, dy) < MIN_POINT_DISTANCE) return;

          arr.push(nextPt);
          setCurrentStroke([...arr]);
        },
        onPanResponderRelease: () => {
          if (!editableRef.current) return;
          commitActiveStroke.current();
        },
        onPanResponderTerminate: () => {
          commitActiveStroke.current();
        },
      }),
    []
  );

  // Slice strokes cleanly for animated replay
  const displayedStrokes = useMemo(() => {
    if (
      !animatedReplay ||
      editable ||
      replayVisiblePoints >= Number.MAX_SAFE_INTEGER
    ) {
      return strokes;
    }
    const result: DrawingStroke[] = [];
    let remaining = replayVisiblePoints;
    for (const stroke of strokes) {
      if (remaining <= 0) break;
      const pts = stroke.points || [];
      if (pts.length <= remaining) {
        result.push(stroke);
        remaining -= pts.length;
      } else {
        result.push({
          ...stroke,
          points: pts.slice(0, remaining),
        });
        remaining = 0;
      }
    }
    return result;
  }, [animatedReplay, editable, replayVisiblePoints, strokes]);

  const widthScale = layout.width > 0 ? layout.width / 360 : 1;
  const isEmptyReadonly =
    !editable && strokes.length === 0 && (!currentStroke || currentStroke.length === 0);

  return (
    <View
      style={[s.canvasBox, style]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width !== layout.width || height !== layout.height) {
          setLayout({ width, height });
        }
      }}
      {...(editable ? panResponder.panHandlers : {})}
    >
      {isEmptyReadonly ? (
        <View style={s.emptyOverlay} pointerEvents="none">
          <Text style={s.emptyText}>{emptyPlaceholder}</Text>
        </View>
      ) : null}

      {layout.width > 0 && layout.height > 0 ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width={layout.width} height={layout.height}>
            {displayedStrokes.map((stroke, idx) => {
              const d = pointsToSvgPath(
                stroke.points,
                layout.width,
                layout.height
              );
              if (!d) return null;
              return (
                <Path
                  key={`stroke-${idx}`}
                  d={d}
                  stroke={stroke.color}
                  strokeWidth={Math.max(1.5, stroke.strokeWidth * widthScale)}
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            })}
            {currentStroke && currentStroke.length > 0 ? (
              <Path
                d={pointsToSvgPath(currentStroke, layout.width, layout.height)}
                stroke={color}
                strokeWidth={Math.max(1.5, strokeWidth * widthScale)}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}
          </Svg>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  canvasBox: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: BorderRadius.md,
    borderWidth: 2,
    borderColor: Colors.border.steelGray,
    overflow: 'hidden',
    position: 'relative',
  },
  emptyOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  emptyText: {
    color: '#64748B',
    fontSize: 13,
    fontWeight: '700',
    fontStyle: 'italic',
    textAlign: 'center',
  },
});
