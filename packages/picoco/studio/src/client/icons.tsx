import type { CSSProperties } from 'react'

interface IconProps {
  size?: number
  style?: CSSProperties
  className?: string
}

/** Authentic Piccc AI cyan-blue gradient squircle + white stepped-P brand mark */
export function PicccBrandMark({ size = 24, style, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" style={style} className={className} aria-hidden="true">
      <defs>
        <linearGradient id="pccBrandMarkGrad" x1="0%" y1="0%" x2="91.1%" y2="107.5%">
          <stop stopColor="#00c9df" />
          <stop offset=".25" stopColor="#018edb" />
          <stop offset=".5" stopColor="#0073dd" />
          <stop offset=".75" stopColor="#005cd5" />
          <stop offset="1" stopColor="#0146c3" />
        </linearGradient>
      </defs>
      <path
        fill="url(#pccBrandMarkGrad)"
        d="M35.17 35.85 L34.09 36.65 Q33.6 37.01 33.03 37.22 L32.39 37.45 Q31.82 37.66 31.21 37.67 L25.57 37.85 L9.9 37.81 Q9.22 37.8 8.56 37.67 L7.56 37.46 Q7.14 37.37 6.76 37.18 L6.33 36.96 Q5.95 36.77 5.62 36.5 L4.94 35.96 Q4.47 35.58 4.08 35.1 L3.37 34.2 Q3.1 33.87 2.91 33.48 L2.7 33.04 Q2.52 32.65 2.44 32.23 L2.15 30.72 Q2 29.92 2 29.1 L1.98 10.16 Q1.98 9.56 2.07 8.98 L2.18 8.33 Q2.27 7.74 2.51 7.21 L3.08 5.95 Q3.23 5.62 3.45 5.32 L3.7 5 Q3.92 4.7 4.2 4.47 L5.63 3.29 Q6.25 2.77 7.02 2.54 L8.75 2.01 Q9.52 1.78 10.32 1.78 L30.12 1.78 Q30.92 1.78 31.69 2.03 L33.34 2.57 Q33.9 2.76 34.37 3.11 L34.91 3.52 Q35.38 3.87 35.74 4.36 L36.96 6.03 Q37.32 6.53 37.51 7.11 L37.72 7.77 Q37.91 8.35 37.91 8.96 L37.93 30.31 Q37.93 31.13 37.64 31.9 L37.14 33.26 Q36.91 33.87 36.52 34.38 L36.08 34.95 Q35.68 35.47 35.17 35.85 Z"
      />
      <path
        fill="#fff"
        fillRule="evenodd"
        d="M9.91 31.45 L9.74 31.12 Q9.59 30.83 9.59 30.5 L9.6 9.89 Q9.6 9.56 9.77 9.28 L9.95 8.96 Q10.12 8.68 10.44 8.68 L27.44 8.56 Q27.65 8.56 27.85 8.67 L28.06 8.79 Q28.25 8.91 28.34 9.11 L28.45 9.35 Q28.54 9.56 28.55 9.8 L28.61 11.87 Q28.61 11.99 28.69 12.09 L28.77 12.2 Q28.84 12.29 28.96 12.29 L31.3 12.34 Q31.52 12.34 31.71 12.46 L31.92 12.58 Q32.11 12.7 32.17 12.92 L32.32 13.46 Q32.42 13.82 32.41 14.19 L32.34 19.93 Q32.33 20.2 32.17 20.41 L31.98 20.64 Q31.82 20.85 31.55 20.87 L28.69 21.11 L28.5 23.31 Q28.48 23.54 28.37 23.73 L28.24 23.95 Q28.13 24.15 27.91 24.15 L16.63 24.38 Q16.36 24.39 16.18 24.6 L15.98 24.84 Q15.8 25.06 15.8 25.34 L15.77 29.6 Q15.76 30.03 15.67 30.45 L15.54 31.03 Q15.47 31.35 15.18 31.5 L14.86 31.67 Q14.57 31.82 14.25 31.82 L10.39 31.75 Q10.07 31.74 9.91 31.45 Z M24.87 18.39 L24.99 15.03 Q25 14.73 24.91 14.44 L24.77 13.95 Q24.73 13.82 24.62 13.74 L24.5 13.66 Q24.38 13.59 24.25 13.59 L16.86 13.49 Q16.66 13.49 16.47 13.57 L16.19 13.68 Q16.06 13.74 15.98 13.86 L15.9 14 Q15.82 14.12 15.82 14.27 L15.72 18.06 Q15.71 18.37 15.92 18.61 L16.15 18.87 Q16.36 19.11 16.67 19.11 L23.81 19.11 Q24.09 19.11 24.33 18.97 L24.61 18.82 Q24.86 18.68 24.87 18.39 Z"
      />
    </svg>
  )
}

/** Monochrome outline icon matching DSH left navigation rail weight */
export function PicccLogoIcon({ size = 18, style, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style} className={className} aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8.5 16.5V7.5h4.3a2.9 2.9 0 0 1 0 5.8H8.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="16.2" cy="15.7" r="1.25" fill="currentColor" />
    </svg>
  )
}

export function SparkleIcon({ size = 15, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M12 3l1.9 5.3L19 10.2l-5.1 1.9L12 17.4l-1.9-5.3L5 10.2l5.1-1.9L12 3z" />
      <path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z" />
    </svg>
  )
}

export function ImageIcon({ size = 15, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="M21 15l-4.5-4.5a1.5 1.5 0 0 0-2.1 0L6 19" />
    </svg>
  )
}

export function VideoIcon({ size = 15, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="3" y="5" width="14" height="14" rx="2.5" />
      <path d="M17 10l4-2.5v9L17 14v-4z" />
    </svg>
  )
}

export function AudioIcon({ size = 15, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M9 18V5l11-2v13" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="17.5" cy="16" r="2.5" />
    </svg>
  )
}

export function WandIcon({ size = 15, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M15 4V2M15 16v-2M8 9h2M20 9h2M17.8 11.8L19 13M17.8 6.2L19 5M3 21l9-9M12.2 6.2L11 5" />
    </svg>
  )
}

export function SlidersIcon({ size = 15, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
    </svg>
  )
}

export function StarIcon({ size = 14, filled = false, className }: IconProps & { filled?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  )
}

export function TrashIcon({ size = 14, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
    </svg>
  )
}

export function DownloadIcon({ size = 14, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
    </svg>
  )
}

export function FolderIcon({ size = 14, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
    </svg>
  )
}

export function CloseIcon({ size = 16, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  )
}

export function RefreshIcon({ size = 14, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M23 4v6h-6M1 20v-6h6" />
      <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
    </svg>
  )
}

export function LayersIcon({ size = 14, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <polygon points="12 2 2 7 12 12 22 7 12 2" />
      <polyline points="2 17 12 22 22 17" />
      <polyline points="2 12 12 17 22 12" />
    </svg>
  )
}

export function SearchIcon({ size = 14, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </svg>
  )
}

export function PlusIcon({ size = 15, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

export function ChevronDownIcon({ size = 13, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M6 9l6 6 6-6" />
    </svg>
  )
}

export function CheckIcon({ size = 13, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M5 13l4 4L19 7" />
    </svg>
  )
}

export function PlayIcon({ size = 14, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M7.5 5.25a1 1 0 0 1 1.52-.85l10.2 6.75a1 1 0 0 1 0 1.7l-10.2 6.75a1 1 0 0 1-1.52-.85V5.25z" />
    </svg>
  )
}

export function BrushIcon({ size = 14, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M18.37 2.63L14 7l-1.59-1.59a2 2 0 0 0-2.82 0L8 7l9 9 1.59-1.59a2 2 0 0 0 0-2.82L17 10l4.37-4.37a2.12 2.12 0 1 0-3-3z" />
      <path d="M9 8c-2 3-4 3.5-7 4l8 10c2-1 6-5 6-7" />
    </svg>
  )
}

export function SendIcon({ size = 14, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  )
}

export function ExternalLinkIcon({ size = 13, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3" />
    </svg>
  )
}

export function CopyIcon({ size = 13, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  )
}

export function LogOutIcon({ size = 14, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
    </svg>
  )
}

export function RatioIcon({ size = 13, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="M8 9h4v4" />
    </svg>
  )
}

export function HardDriveIcon({ size = 15, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M22 12H2M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
    </svg>
  )
}

export function ArrowRightIcon({ size = 14, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}
