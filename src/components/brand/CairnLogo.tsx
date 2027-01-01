"use client";

interface CairnLogoProps {
  size?: "xs" | "sm" | "md" | "lg";
  surface?: "white" | "violet" | "transparent";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<CairnLogoProps["size"]>, string> = {
  xs: "h-8 w-8",
  sm: "h-9 w-9",
  md: "h-10 w-10",
  lg: "h-11 w-11",
};

const SURFACE_CLASSES: Record<NonNullable<CairnLogoProps["surface"]>, string> = {
  white: "bg-white shadow-xs",
  violet: "bg-gradient-to-br from-[#4c1d95] to-[#7c3aed] shadow-md",
  transparent: "bg-transparent",
};

export function CairnLogo({
  size = "md",
  surface = "white",
  className = "",
}: CairnLogoProps) {
  const isVioletBg = surface === "violet";
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-xl ${SIZE_CLASSES[size]} ${SURFACE_CLASSES[surface]} ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 40 40"
        fill="none"
        className="h-[72%] w-[72%]"
      >
        {/* Summit Emerald Guide Beacon */}
        <circle cx="20" cy="6.5" r="3" fill="#25d366" />
        {/* Top Cairn Peak Stone */}
        <path
          d="M15.2 16.2L20 10.6L24.8 16.2C25.3 16.8 24.9 17.7 24.1 17.7H15.9C15.1 17.7 14.7 16.8 15.2 16.2Z"
          fill={isVioletBg ? "#ffffff" : "#7c3aed"}
        />
        {/* Middle Cairn Stone */}
        <rect
          x="10.5"
          y="20.2"
          width="19"
          height="5.2"
          rx="2.6"
          fill={isVioletBg ? "rgba(255,255,255,0.88)" : "#6d28d9"}
        />
        {/* Base Foundation Cairn Stone */}
        <rect
          x="6"
          y="27.8"
          width="28"
          height="6.2"
          rx="3.1"
          fill={isVioletBg ? "rgba(255,255,255,0.72)" : "#4c1d95"}
        />
      </svg>
    </span>
  );
}
