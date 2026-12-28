import './banner.css';
export interface BannerProps {
  message: string;
  tone?: 'info' | 'error' | 'success' | 'warning';
  dismissible?: boolean;
  dismissLabel?: string;
  onDismiss?: () => void;
}
export function Banner({ message, tone = 'info', dismissible = false, dismissLabel, onDismiss }: Readonly<BannerProps>) {
  return <div className="bds-banner" data-tone={tone}>
    <output role={tone === 'error' ? 'alert' : 'status'}>{message}</output>
    {dismissible && dismissLabel && <span className="bds-focus-room"><button type="button" className="bds-focus" onClick={onDismiss}>{dismissLabel}</button></span>}
  </div>;
}
