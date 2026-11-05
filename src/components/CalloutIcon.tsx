import {
  CircleAlert,
  CircleCheck,
  Info,
  Lightbulb,
  OctagonAlert,
  TriangleAlert,
} from 'lucide-react';
export function CalloutIcon({
  type = 'info',
  alert,
}: {
  type?: string;
  alert?: string;
}) {
  const icons = {
    NOTE: Info,
    TIP: Lightbulb,
    IMPORTANT: CircleAlert,
    WARNING: TriangleAlert,
    CAUTION: OctagonAlert,
    info: Info,
    success: CircleCheck,
    warn: TriangleAlert,
    error: OctagonAlert,
  };
  const Icon = icons[(alert || type) as keyof typeof icons] ?? Info;
  return <Icon size={21} strokeWidth={1.8} aria-hidden="true" />;
}
