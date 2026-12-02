import { type Profile } from '@/lib/types';
import { Phone, MessageSquare, Mail, FileText, Calendar, Clock, ChevronDown, ChevronRight } from 'lucide-react';

export interface Activity {
  id: string;
  lead_id: string;
  profile_id: string;
  activity_type: 'call' | 'text' | 'email' | 'note' | 'meeting' | 'other';
  content: string;
  outcome: string | null;
  created_at: string;
  next_follow_up_at: string | null;
  /** Which table the lead lives in; decides the detail-page link. */
  lead_table?: 'leads' | 'linkedin_leads';
}

export interface ActivityGroup {
  profileId: string;
  profileName: string;
  profileEmail: string | null;
  count: number;
  activities: Activity[];
}

export interface LeadInfo {
  id: string;
  title: string | null;
  status: string;
}

export { Profile };

export const ACTIVITY_ICONS: Record<string, any> = {
  call: Phone,
  text: MessageSquare,
  email: Mail,
  note: FileText,
  meeting: Calendar,
  other: Clock,
};

export const ACTIVITY_COLORS: Record<string, string> = {
  call: 'bg-secondary/60 text-muted border-border/30',
  text: 'bg-primary/20 text-accent border-primary/30',
  email: 'bg-violet/20 text-violet border-violet/30',
  note: 'bg-amber/20 text-amber border-amber/30',
  meeting: 'bg-lime/20 text-lime border-lime/30',
  other: 'bg-secondary/60 text-muted border-border/30',
};

export const DATE_FILTERS = [
  { value: '24h', label: '24 Hours' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: 'all', label: 'All Time' },
];

export const STATUS_COLORS: Record<string, string> = {
  new: 'text-ink-2 border-[var(--line-2)] bg-card',
  contacted: 'text-violet border-violet/40 bg-violet/10',
  interested: 'text-lime border-lime/45 bg-lime/10',
  not_interested: 'text-red border-red/40 bg-red/10',
  send_info: 'text-amber border-amber/45 bg-amber/10',
  meeting_booked: 'text-cyan border-cyan/45 bg-cyan/10',
};

export const formatDate = (dateStr: string): string => {
  if (!dateStr) return '-';
  return new Date(dateStr).toLocaleString();
};

export const getTimeAgo = (dateStr: string): string => {
  const date = new Date(dateStr);
  const now = new Date();
  const diffHours = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60));
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays > 0) return `${diffDays}d ago`;
  if (diffHours > 0) return `${diffHours}h ago`;
  const diffMins = Math.floor((now.getTime() - date.getTime()) / (1000 * 60));
  if (diffMins > 0) return `${diffMins}m ago`;
  return 'just now';
};

export { ChevronDown, ChevronRight };
