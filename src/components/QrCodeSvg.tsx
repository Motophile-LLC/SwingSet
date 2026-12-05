import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import QRCode from 'qrcode';
import Svg, { Path, Rect } from 'react-native-svg';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  quietZone?: number;
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 180,
  quietZone = 12,
}) => {
  const matrix = useMemo(() => {
    const cleanVal = (value || 'ludivic://').trim();
    const qr = QRCode.create(cleanVal, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const data = qr.modules.data;
    const parts: string[] = [];

    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (data[row * count + col]) {
          parts.push(`M${col},${row}h1v1h-1z`);
        }
      }
    }

    return {
      count,
      pathD: parts.join(''),
    };
  }, [value]);

  return (
    <View style={[s.frame, { padding: quietZone }]}>
      <Svg
        width={size}
        height={size}
        viewBox={`0 0 ${matrix.count} ${matrix.count}`}
      >
        <Rect
          x={0}
          y={0}
          width={matrix.count}
          height={matrix.count}
          fill="#FFFFFF"
        />
        <Path d={matrix.pathD} fill="#0A0A10" />
      </Svg>
    </View>
  );
};

const s = StyleSheet.create({
  frame: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
});
