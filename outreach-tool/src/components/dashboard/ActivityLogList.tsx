import { type ActivityEntry } from '@/components/dashboard/analytics-types';

interface ActivityLogListProps {
  title: string;
  description: string;
  activityLog: ActivityEntry[];
  leadsReceivedLog: ActivityEntry[];
  showReceived: boolean;
}

export default function ActivityLogList({
  title,
  description,
  activityLog,
  leadsReceivedLog,
  showReceived = false,
}: ActivityLogListProps) {
  const hasContent = activityLog.length > 0 || (showReceived && leadsReceivedLog.length > 0);

  return (
    <div className="panel">
      <div className="panel-head">
        <h2 className="text-[12px] font-bold text-foreground">{title.toLowerCase()}</h2>
        <p className="text-[11px] text-ink-2">{description}</p>
      </div>

      {!hasContent ? (
        <p className="text-[11.5px] text-ink-2 py-8 text-center">no recent activity</p>
      ) : (
        <div>
          {showReceived && leadsReceivedLog.map((entry) => (
            <ActivityItem key={entry.id} entry={entry} dotColor="bg-lime" />
          ))}
          {activityLog.map((entry) => (
            <ActivityItem key={entry.id} entry={entry} dotColor="bg-cyan" />
          ))}
        </div>
      )}
    </div>
  );
}

function ActivityItem({ entry, dotColor }: { entry: ActivityEntry; dotColor: string }) {
  return (
    <div className="flex items-center gap-3 px-4 py-2.5 border-t border-border first:border-t-0">
      <div className={`w-1.5 h-1.5 rounded-full ${dotColor} flex-shrink-0`} />
      <div className="flex-1 min-w-0">
        <p className="text-[11.5px] text-ink-2 truncate">{entry.description}</p>
        <p className="text-[11px] text-ink-2 mt-0.5">
          {new Date(entry.timestamp).toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </p>
      </div>
    </div>
  );
}
