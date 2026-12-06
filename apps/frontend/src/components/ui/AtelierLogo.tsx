import React, { useId } from "react";

interface AtelierLogoProps extends React.SVGProps<SVGSVGElement> {
  size?: number;
}

/** App-icon style mark: an "A" under a low sun on a navy-to-ocean sky. */
export default function AtelierLogo({ size = 32, className = "", ...props }: AtelierLogoProps) {
  const id = useId();
  const sky = `${id}-sky`;
  const sheen = `${id}-sheen`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      {...props}
    >
      <defs>
        <linearGradient id={sky} x1="10" y1="4" x2="54" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4379A2" />
          <stop offset="100%" stopColor="#24395B" />
        </linearGradient>
        <linearGradient id={sheen} x1="32" y1="0" x2="32" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${sky})`} />
      <rect width="64" height="64" rx="15" fill={`url(#${sheen})`} />
      <circle cx="45" cy="19" r="5.5" fill="#F6DB96" />
      <path d="M32 15 47 49h-7l-3.2-8H27.2L24 49h-7L32 15Zm0 13.5L29.4 35h5.2L32 28.5Z" fill="#FCF7EF" />
    </svg>
  );
}
