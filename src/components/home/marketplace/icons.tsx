/**
 * Icons used by the marketplace showcase. Data files store icon *names*; this
 * map turns them into components so the data layer stays free of React.
 */
import {
  BadgePercent,
  BatteryCharging,
  ChefHat,
  Cpu,
  Fan,
  FileText,
  Gauge,
  Layers,
  Lightbulb,
  MessageCircle,
  Monitor,
  Package,
  PackageCheck,
  ScanSearch,
  Sparkles,
  Star,
  Store,
  Sun,
  Truck,
  Volume2,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";

const icons: Record<string, LucideIcon> = {
  "badge-percent": BadgePercent,
  "battery-charging": BatteryCharging,
  "cooking-pot": ChefHat,
  cpu: Cpu,
  fan: Fan,
  "file-text": FileText,
  gauge: Gauge,
  layers: Layers,
  lightbulb: Lightbulb,
  "message-circle": MessageCircle,
  monitor: Monitor,
  package: Package,
  "package-check": PackageCheck,
  "scan-search": ScanSearch,
  sparkles: Sparkles,
  star: Star,
  store: Store,
  sun: Sun,
  truck: Truck,
  "volume-2": Volume2,
  wrench: Wrench,
  zap: Zap,
};

export function ShowcaseIcon({
  name,
  className,
  strokeWidth = 1.8,
  solid = false,
}: {
  name: string;
  className?: string;
  strokeWidth?: number;
  /** Filled ("solid") weight, used where the older design used icon fonts. */
  solid?: boolean;
}) {
  const Icon = icons[name] ?? Package;
  return (
    <Icon
      className={className}
      strokeWidth={strokeWidth}
      fill={solid ? "currentColor" : "none"}
      aria-hidden="true"
    />
  );
}