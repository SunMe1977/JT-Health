import { motion } from 'framer-motion'
import {
  LineChart,
  Line,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ComposedChart,
} from 'recharts'
import { TrendingUp, TrendingDown, Minus } from 'lucide-react'
import { useState, useEffect } from 'react'

interface ChartDataPoint {
  name: string
  value: number
  [key: string]: any
}

interface ChartProps {
  data: ChartDataPoint[]
  type?: 'line' | 'area' | 'bar' | 'pie' | 'composed'
  xKey?: string
  yKeys?: string | string[]
  colors?: string[]
  height?: number
  showGrid?: boolean
  showLegend?: boolean
  showTooltip?: boolean
  animated?: boolean
  title?: string
  subtitle?: string
  unit?: string
  className?: string
}

export function Chart({
  data,
  type = 'line',
  xKey = 'name',
  yKeys = 'value',
  colors = ['#0f766e', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'],
  height = 300,
  showGrid = true,
  showLegend = true,
  showTooltip = true,
  animated = true,
  title,
  subtitle,
  unit = '',
  className = '',
}: ChartProps) {
  const yKeyArray = Array.isArray(yKeys) ? yKeys : [yKeys]

  const customTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="custom-tooltip"
        >
          <p className="tooltip-label">{label}</p>
          {payload.map((entry: any, index: number) => (
            <p key={index} className="tooltip-value" style={{ color: entry.color }}>
              <strong>{entry.name}:</strong> {entry.value.toLocaleString()}
              {unit ? ` ${unit}` : ''}
            </p>
          ))}
        </motion.div>
      )
    }
    return null
  }

  const renderChart = () => {
    const commonProps = {
      data,
      margin: { top: 20, right: 30, left: 20, bottom: 20 },
    }

    switch (type) {
      case 'line':
        return (
          <LineChart {...commonProps}>
            {showGrid && <CartesianGrid strokeDasharray="3 3" opacity={0.3} />}
            <XAxis dataKey={xKey} tick={{ fontSize: 12 }} />
            <YAxis tick={{ fontSize: 12 }} />
            {showTooltip && <Tooltip content={customTooltip} />}
            {showLegend && <Legend />}
            {yKeyArray.map((key, index) => (
              <Line
                key={key}
                type="monotone"
                dataKey={key}
                stroke={colors[index % colors.length]}
                strokeWidth={2}
                dot={{ r: 4, strokeWidth: 2 }}
                activeDot={{ r: 6 }}
                animationDuration={animated ? 800 : 0}
              />
            ))}
          </LineChart>
        )

      case 'area':
        return (
          <AreaChart {...commonProps}>
            {showGrid && <CartesianGrid strokeDasharray="3 3" opacity={0.3} />}
            <XAxis dataKey={xKey} tick={{ fontSize: 12 }} />
            <YAxis tick={{ fontSize: 12 }} />
            {showTooltip && <Tooltip content={customTooltip} />}
            {showLegend && <Legend />}
            {yKeyArray.map((key, index) => (
              <Area
                key={key}
                type="monotone"
                dataKey={key}
                stroke={colors[index % colors.length]}
                fill={colors[index % colors.length]}
                fillOpacity={0.2}
                strokeWidth={2}
                animationDuration={animated ? 800 : 0}
              />
            ))}
          </AreaChart>
        )

      case 'bar':
        return (
          <BarChart {...commonProps} layout="vertical">
            {showGrid && <CartesianGrid strokeDasharray="3 3" opacity={0.3} vertical={false} />}
            <XAxis type="number" tick={{ fontSize: 12 }} />
            <YAxis type="category" dataKey={xKey} tick={{ fontSize: 12 }} width={100} />
            {showTooltip && <Tooltip content={customTooltip} />}
            {showLegend && <Legend />}
            {yKeyArray.map((key, index) => (
              <Bar
                key={key}
                dataKey={key}
                fill={colors[index % colors.length]}
                radius={[4, 4, 0, 0]}
                animationDuration={animated ? 800 : 0}
              />
            ))}
          </BarChart>
        )

      case 'pie':
        return (
          <PieChart {...commonProps}>
            {showTooltip && <Tooltip content={customTooltip} />}
            {showLegend && <Legend />}
            <Pie
              data={data}
              cx="50%"
              cy="50%"
              innerRadius={60}
              outerRadius={100}
              dataKey={yKeyArray[0]}
              nameKey={xKey}
              label={({ name, percent }) => `${name} ${((percent || 0) * 100).toFixed(1)}%`}
              labelLine={false}
            >
              {data.map((_, index) => (
                <Cell key={`cell-${index}`} fill={colors[index % colors.length]} />
              ))}
            </Pie>
          </PieChart>
        )

      case 'composed':
        return (
          <ComposedChart {...commonProps}>
            {showGrid && <CartesianGrid strokeDasharray="3 3" opacity={0.3} />}
            <XAxis dataKey={xKey} tick={{ fontSize: 12 }} />
            <YAxis yAxisId="left" tick={{ fontSize: 12 }} orientation="left" />
            <YAxis yAxisId="right" tick={{ fontSize: 12 }} orientation="right" />
            {showTooltip && <Tooltip content={customTooltip} />}
            {showLegend && <Legend />}
            {yKeyArray.map((key, index) =>
              index === 0 ? (
                <Bar
                  key={key}
                  dataKey={key}
                  fill={colors[index % colors.length]}
                  yAxisId="left"
                  radius={[4, 4, 0, 0]}
                  animationDuration={animated ? 800 : 0}
                />
              ) : (
                <Line
                  key={key}
                  type="monotone"
                  dataKey={key}
                  stroke={colors[index % colors.length]}
                  strokeWidth={2}
                  yAxisId="right"
                  dot={{ r: 4 }}
                  animationDuration={animated ? 800 : 0}
                />
              ),
            )}
          </ComposedChart>
        )

      default:
        return null
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className={`chart-container ${className}`}
      style={{ height }}
    >
      {(title || subtitle) && (
        <div className="chart-header">
          {title && <h3>{title}</h3>}
          {subtitle && <p>{subtitle}</p>}
        </div>
      )}
      <ResponsiveContainer width="100%" height="100%">
        {renderChart()}
      </ResponsiveContainer>
    </motion.div>
  )
}

export function KPICard({
  title,
  value,
  change,
  changeType = 'neutral',
  icon: Icon,
  color = '#0f766e',
  format = (v: number) => v.toLocaleString(),
  className = '',
}: {
  title: string
  value: number | string
  change?: number
  changeType?: 'positive' | 'negative' | 'neutral'
  icon?: React.ComponentType<{ size?: number }>
  color?: string
  format?: (value: number) => string
  className?: string
}) {
  const [animateValue, setAnimateValue] = useState(0)

  useEffect(() => {
    const target = typeof value === 'number' ? value : parseFloat(String(value))
    const duration = 1000
    const startTime = Date.now()
    const startValue = 0

    const animate = () => {
      const elapsed = Date.now() - startTime
      const progress = Math.min(elapsed / duration, 1)
      const eased = 1 - Math.pow(1 - progress, 3)
      setAnimateValue(Math.round(startValue + (target - startValue) * eased))
      if (progress < 1) requestAnimationFrame(animate)
    }
    animate()
  }, [value])

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className={`kpi-card ${className}`}
      style={{ '--kpi-color': color } as React.CSSProperties}
    >
      <div className="kpi-icon" style={{ backgroundColor: `${color}20`, color }}>
        {Icon && <Icon size={24} />}
      </div>
      <div className="kpi-content">
        <p className="kpi-title">{title}</p>
        <div className="kpi-value-row">
          <span className="kpi-value">{typeof value === 'number' ? format(animateValue) : value}</span>
          {change !== undefined && (
            <span className={`kpi-change ${changeType}`}>
              {changeType === 'positive' && <TrendingUp size={14} />}
              {changeType === 'negative' && <TrendingDown size={14} />}
              {changeType === 'neutral' && <Minus size={14} />}
              {Math.abs(change).toFixed(1)}%
            </span>
          )}
        </div>
      </div>
    </motion.div>
  )
}

export function KPISummary({
  data,
}: {
  data: Array<{
    title: string
    value: number
    change?: number
    icon?: React.ComponentType<{ size?: number }>
    color?: string
    format?: (v: number) => string
  }>
}) {
  return (
    <div className="kpi-grid" role="list">
      {data.map((item, index) => (
        <KPICard key={item.title} {...item} className={`kpi-animated-${index}`} />
      ))}
    </div>
  )
}

export function PatientVitalsChart({ data }: { data: ChartDataPoint[] }) {
  return (
    <Chart
      data={data}
      type="line"
      xKey="time"
      yKeys={['systolic', 'diastolic', 'heartRate', 'temperature']}
      colors={['#ef4444', '#3b82f6', '#f59e0b', '#22c55e']}
      height={350}
      title="Vitalparameter Verlauf"
      unit=""
    />
  )
}

export function AppointmentStatsChart({ data }: { data: ChartDataPoint[] }) {
  return (
    <Chart
      data={data}
      type="bar"
      xKey="day"
      yKeys={['completed', 'cancelled', 'noShow', 'scheduled']}
      colors={['#16794a', '#b42318', '#f59e0b', '#0f766e']}
      height={300}
      title="Terminstatistik"
    />
  )
}

export function DiagnosisDistributionChart({ data }: { data: ChartDataPoint[] }) {
  return (
    <Chart
      data={data}
      type="pie"
      xKey="diagnosis"
      yKeys="count"
      colors={['#0f766e', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316']}
      height={350}
      title="Diagnoseverteilung"
    />
  )
}

export function TreatmentProgressChart({ data }: { data: ChartDataPoint[] }) {
  return (
    <Chart
      data={data}
      type="area"
      xKey="week"
      yKeys={['painScore', 'mobilityScore', 'qualityOfLife']}
      colors={['#ef4444', '#f59e0b', '#16794a']}
      height={300}
      title="Behandlungsfortschritt"
    />
  )
}
