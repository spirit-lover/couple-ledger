import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Rect, Text as SvgText } from 'react-native-svg';
import { useAppTheme } from '../theme/theme';
import { formatMoney } from '../utils/calculator';

interface TrendPoint {
  key: string;
  label: string;
  expense: number;
  income: number;
}

/**
 * 基于 react-native-svg 的原生收支双柱状趋势图（支出 vs 收入，支持横向滚动查看整月 30 天）
 */
export const TrendBarChart: React.FC<{ data: TrendPoint[] }> = ({ data }) => {
  const colors = useAppTheme();

  if (!data || data.length === 0) {
    return null;
  }

  const maxVal = Math.max(
    10,
    ...data.flatMap((d) => [d.expense || 0, d.income || 0]),
  );

  const chartHeight = 156;
  const barAreaHeight = 118;
  const groupWidth = data.length > 14 ? 38 : 46;
  const svgWidth = Math.max(320, data.length * groupWidth + 24);

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <Svg width={svgWidth} height={chartHeight}>
        <Line
          x1={8}
          y1={barAreaHeight + 8}
          x2={svgWidth - 8}
          y2={barAreaHeight + 8}
          stroke={colors.border}
          strokeWidth={1}
        />
        {data.map((pt, index) => {
          const xBase = 14 + index * groupWidth;
          const expH = Math.max(
            pt.expense > 0 ? 3 : 0,
            Math.round((pt.expense / maxVal) * barAreaHeight),
          );
          const incH = Math.max(
            pt.income > 0 ? 3 : 0,
            Math.round((pt.income / maxVal) * barAreaHeight),
          );

          return (
            <G key={pt.key}>
              <Rect
                x={xBase}
                y={barAreaHeight + 8 - expH}
                width={10}
                height={expH}
                rx={4}
                fill={colors.expense}
              />
              <Rect
                x={xBase + 12}
                y={barAreaHeight + 8 - incH}
                width={10}
                height={incH}
                rx={4}
                fill={colors.income}
              />
              <SvgText
                x={xBase + 11}
                y={chartHeight - 10}
                fontSize="10"
                fill={colors.textMuted}
                textAnchor="middle"
              >
                {pt.label}
              </SvgText>
            </G>
          );
        })}
      </Svg>
    </ScrollView>
  );
};

interface DonutSlice {
  name: string;
  color: string;
  amount: number;
  percent: number;
}

/**
 * 基于 react-native-svg Circle strokeDasharray 绘制的分类占比环形饼图
 */
export const CategoryDonutChart: React.FC<{
  slices: DonutSlice[];
  totalAmount: number;
  centerLabel: string;
}> = ({ slices, totalAmount, centerLabel }) => {
  const colors = useAppTheme();
  const size = 168;
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativePercent = 0;

  return (
    <View style={styles.donutWrapper}>
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={colors.surfaceMuted}
          strokeWidth={strokeWidth}
          fill="transparent"
        />
        {slices.map((slice) => {
          const ratio = Math.max(0, Math.min(1, slice.percent / 100));
          const dashLength = ratio * circumference;
          const dashOffset = -cumulativePercent * circumference;
          cumulativePercent += ratio;

          return (
            <Circle
              key={slice.name}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke={slice.color}
              strokeWidth={strokeWidth}
              fill="transparent"
              strokeDasharray={`${dashLength} ${circumference}`}
              strokeDashoffset={dashOffset}
              rotation={-90}
              origin={`${size / 2}, ${size / 2}`}
            />
          );
        })}
      </Svg>
      <View style={styles.donutCenter} pointerEvents="none">
        <Text style={[styles.donutLabel, { color: colors.textMuted }]}>
          {centerLabel}
        </Text>
        <Text
          style={[styles.donutTotal, { color: colors.textPrimary }]}
          numberOfLines={1}
        >
          {formatMoney(totalAmount)}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  donutWrapper: {
    width: 168,
    height: 168,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
  },
  donutCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: 108,
  },
  donutLabel: {
    fontSize: 11,
    marginBottom: 2,
  },
  donutTotal: {
    fontSize: 14,
    fontWeight: '700',
  },
});
