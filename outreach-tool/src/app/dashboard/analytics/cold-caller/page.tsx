'use client';

import React, { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import Link from 'next/link';
import { ArrowLeft, Calendar, Search, Play } from 'lucide-react';

interface Lead {
  id: string;
  name: string;
  phone: string;
  company: string;
}

interface Log {
  id: string;
  caller_id: string;
  from_number: string;
  to_number: string;
  direction: string;
  status: string;
  recording_url: string | null;
  duration_seconds: number;
  created_at: string;
  lead: Lead | null;
}

const formatDate = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const formatDateTime = (dateStr: string) => {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  return d.toLocaleString();
};

const formatDuration = (seconds: number) => {
  if (!seconds) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

export default function ColdCallerAnalyticsPage() {
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [searchTerm, setSearchTerm] = useState('');
  const [logs, setLogs] = useState<Log[]>([]);
  const [filteredLogs, setFilteredLogs] = useState<Log[]>([]);
  const [loading, setLoading] = useState(true);
  const [playingUrl, setPlayingUrl] = useState<string | null>(null);

  useEffect(() => {
    loadLogs();
  }, []);

  const loadLogs = async () => {
    // leads has title and phone, not name and company: asking for columns that do
    // not exist made this request fail and the page showed no calls at all. A call
    // to a LinkedIn contact hangs off linkedin_leads instead, through its own key.
    const { data, error } = await supabase
      .from('call_logs')
      .select('*, leads(title, phone), linkedin_leads(lead_name, title, phone)')
      .order('created_at', { ascending: false });

    if (!error && data) {
      const formattedLogs: Log[] = data.map(log => {
        const business = log.leads as { title: string | null; phone: string | null } | null;
        const contact = log.linkedin_leads as { lead_name: string | null; title: string | null; phone: string | null } | null;

        return {
          id: log.id,
          caller_id: log.caller_id,
          from_number: log.from_number,
          to_number: log.to_number,
          direction: log.direction,
          status: log.status,
          recording_url: log.recording_url,
          duration_seconds: log.duration_seconds,
          created_at: log.created_at,
          lead: business
            ? {
                id: '',
                name: business.title || '',
                phone: business.phone || '',
                company: '',
              }
            : contact
              ? {
                  id: '',
                  name: contact.lead_name || '',
                  phone: contact.phone || '',
                  // The second line of the row. A contact is a person, so what sits
                  // there is their job title rather than a company.
                  company: contact.title || '',
                }
              : null,
        };
      });
      setLogs(formattedLogs);
      setFilteredLogs(formattedLogs);
    }
    setLoading(false);
  };

  useEffect(() => {
    let filtered = logs;
    
    // Filter by date
    const dateStr = formatDate(selectedDate);
    filtered = filtered.filter(log => 
      log.created_at && log.created_at.startsWith(dateStr)
    );

    // Filter by search
    if (searchTerm) {
      filtered = filtered.filter(log =>
        log.from_number?.includes(searchTerm) ||
        log.to_number?.includes(searchTerm) ||
        (log.lead?.name && log.lead.name.toLowerCase().includes(searchTerm.toLowerCase())) ||
        log.status?.includes(searchTerm.toLowerCase())
      );
    }

    setFilteredLogs(filtered);
  }, [selectedDate, searchTerm, logs]);

  const handlePlay = (url: string) => {
    setPlayingUrl(url);
  };

  const handleStop = () => {
    setPlayingUrl(null);
  };

  const getStatusBadge = (status: string) => {
    const styles: Record<string, string> = {
      answered: 'bg-lime/20 text-lime border border-lime/30',
      busy: 'bg-amber/20 text-amber border border-amber/30',
      no_answer: 'bg-card text-muted border border-border',
      failed: 'bg-red/20 text-red border border-red/30',
      completed: 'bg-card text-muted border border-border',
      initiated: 'bg-violet/20 text-violet border border-violet/30',
    };
    const style = styles[status] || 'bg-card text-muted border border-border';
    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium ${style}`}>
        {status}
      </span>
    );
  };

  return (
    <div className="min-h-screen">
      {/* Header */}
      <nav className="border-b border-border p-4 flex items-center justify-between">
        <div className="flex items-center space-x-4">
          <Link href="/dashboard" className="text-muted hover:text-muted">
            <ArrowLeft size={20} />
          </Link>
          <h1 className="text-xl font-bold text-muted">Call Analytics</h1>
        </div>
      </nav>

      <div className="max-w-7xl mx-auto p-6">
        {/* Filters */}
        <div className="flex items-center space-x-4 mb-6">
          <div className="flex items-center space-x-2">
            <label className="text-sm font-medium text-muted">Date:</label>
            <input
              type="date"
              value={formatDate(selectedDate)}
              onChange={(e) => setSelectedDate(new Date(e.target.value))}
              className="border border-border rounded px-3 py-2 text-sm"
            />
          </div>

          <div className="flex-1">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 text-muted" size={16} />
              <input
                type="text"
                placeholder="Search by number, lead name, or status..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full border border-border rounded-lg pl-10 pr-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>
        </div>

        {/* Summary Stats */}
        <div className="grid grid-cols-4 gap-4 mb-6">
          <div className="bg-foreground border border-border rounded-lg p-4 text-center">
            <div className="text-2xl font-bold text-muted">{filteredLogs.length}</div>
            <div className="text-[11.5px] text-ink-2">Total Calls</div>
          </div>
          <div className="bg-foreground border border-border rounded-lg p-4 text-center">
            <div className="text-2xl font-bold text-lime">
              {filteredLogs.filter(l => l.status === 'answered' || l.status === 'completed').length}
            </div>
            <div className="text-[11.5px] text-ink-2">Answered</div>
          </div>
          <div className="bg-foreground border border-border rounded-lg p-4 text-center">
            <div className="text-2xl font-bold text-primary">
              {Math.floor(filteredLogs.reduce((sum, l) => sum + (l.duration_seconds || 0), 0) / 60)}m
            </div>
            <div className="text-[11.5px] text-ink-2">Total Duration</div>
          </div>
          <div className="bg-foreground border border-border rounded-lg p-4 text-center">
            <div className="text-2xl font-bold text-violet">
              {filteredLogs.filter(l => l.recording_url).length}
            </div>
            <div className="text-[11.5px] text-ink-2">Recordings</div>
          </div>
        </div>

        {/* Call Logs Table */}
        <div className="bg-foreground border border-border rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-background border-b border-border">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-muted uppercase">Time</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-muted uppercase">From</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-muted uppercase">To</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-muted uppercase">Lead</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-muted uppercase">Status</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-muted uppercase">Duration</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-muted uppercase">Recording</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredLogs.map(log => (
                  <tr key={log.id} className="hover:bg-background">
                    <td className="px-6 py-4 whitespace-nowrap text-[11.5px] text-ink-2">
                      {log.created_at ? formatDateTime(log.created_at) : '-'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-[11.5px] text-ink-2">{log.from_number}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-[11.5px] text-ink-2">{log.to_number}</td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {log.lead ? (
                        <div>
                          <div className="font-medium text-muted">{log.lead.name}</div>
                          <div className="text-[11.5px] text-ink-2">{log.lead.company}</div>
                        </div>
                      ) : '-'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">{getStatusBadge(log.status)}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-[11.5px] text-ink-2">{formatDuration(log.duration_seconds || 0)}</td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {log.recording_url ? (
                        playingUrl === log.recording_url ? (
                          <button
                            onClick={handleStop}
                            className="text-red hover:text-red"
                          >
                            Stop
                          </button>
                        ) : (
                          <button
                            onClick={() => handlePlay(log.recording_url!)}
                            className="text-primary hover:text-primary"
                          >
                            Play
                          </button>
                        )
                      ) : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {filteredLogs.length === 0 && !loading && (
            <div className="text-center py-12 text-muted">
              No calls found for this date.
            </div>
          )}
        </div>

        {/* Audio Player */}
        {playingUrl && (
          <div className="fixed bottom-0 left-0 right-0 bg-foreground border-t border-border p-4">
            <audio controls autoPlay className="w-full max-w-2xl mx-auto">
              <source src={playingUrl} type="audio/wav" />
            </audio>
          </div>
        )}
      </div>
    </div>
  );
}
