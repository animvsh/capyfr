'use client';

import { useState } from 'react';
import { X, Calendar, Clock, Check, ExternalLink } from 'lucide-react';
import type { DeduplicatedLead } from '@/types';
import { cn } from '@/lib/utils';

interface BookingModalProps {
  lead: DeduplicatedLead;
  isOpen: boolean;
  onClose: () => void;
  onBooked: () => void;
}

export function BookingModal({ lead, isOpen, onClose, onBooked }: BookingModalProps) {
  const [selectedDate, setSelectedDate] = useState(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow.toISOString().split('T')[0];
  });
  const [selectedTime, setSelectedTime] = useState('10:00');
  const [duration, setDuration] = useState(30);

  if (!isOpen) return null;

  const timeSlots = [
    '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
    '12:00', '12:30', '13:00', '13:30', '14:00', '14:30',
    '15:00', '15:30', '16:00', '16:30', '17:00'
  ];

  const createGoogleCalendarUrl = () => {
    const startDate = new Date(`${selectedDate}T${selectedTime}`);
    const endDate = new Date(startDate.getTime() + duration * 60000);

    const title = encodeURIComponent(`Call with ${lead.name}`);
    const details = encodeURIComponent(
      `Meeting with ${lead.name}\n` +
      (lead.phone ? `Phone: ${lead.phone}\n` : '') +
      (lead.email ? `Email: ${lead.email}\n` : '') +
      (lead.website ? `Website: ${lead.website}\n` : '') +
      `\nLead from CapyWeb`
    );

    const formatGoogleDate = (d: Date) => d.toISOString().replace(/-|:|\.\d{3}/g, '');
    const dates = `${formatGoogleDate(startDate)}/${formatGoogleDate(endDate)}`;

    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&details=${details}&dates=${dates}`;
  };

  const handleBook = () => {
    window.open(createGoogleCalendarUrl(), '_blank');
    onBooked();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />
      
      {/* Modal */}
      <div className="relative bg-[var(--card)] border border-[var(--border)] rounded-2xl w-full max-w-md overflow-hidden animate-slide-up">
        {/* Header */}
        <div className="p-4 border-b border-[var(--border)] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-green-600/20 flex items-center justify-center">
              <Calendar className="w-5 h-5 text-green-400" />
            </div>
            <div>
              <h3 className="font-semibold">Schedule Call</h3>
              <p className="text-sm text-gray-400 truncate max-w-[200px]">{lead.name}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-[var(--background)] rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-4">
          {/* Date Picker */}
          <div>
            <label className="block text-sm font-medium mb-2">Date</label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              min={new Date().toISOString().split('T')[0]}
              className="w-full px-4 py-3 bg-[var(--background)] border border-[var(--border)] rounded-xl focus:outline-none focus:border-green-500"
            />
          </div>

          {/* Time Slots */}
          <div>
            <label className="block text-sm font-medium mb-2">
              <Clock className="w-4 h-4 inline mr-1" />
              Time
            </label>
            <div className="grid grid-cols-4 gap-2 max-h-[140px] overflow-y-auto pr-1">
              {timeSlots.map((time) => (
                <button
                  key={time}
                  onClick={() => setSelectedTime(time)}
                  className={cn(
                    "px-3 py-2 rounded-lg text-sm transition-colors",
                    selectedTime === time
                      ? "bg-green-600 text-white"
                      : "bg-[var(--background)] hover:bg-[var(--card-hover)] border border-[var(--border)]"
                  )}
                >
                  {time}
                </button>
              ))}
            </div>
          </div>

          {/* Duration */}
          <div>
            <label className="block text-sm font-medium mb-2">Duration</label>
            <div className="flex gap-2">
              {[15, 30, 45, 60].map((mins) => (
                <button
                  key={mins}
                  onClick={() => setDuration(mins)}
                  className={cn(
                    "flex-1 px-3 py-2 rounded-lg text-sm transition-colors",
                    duration === mins
                      ? "bg-green-600 text-white"
                      : "bg-[var(--background)] hover:bg-[var(--card-hover)] border border-[var(--border)]"
                  )}
                >
                  {mins}m
                </button>
              ))}
            </div>
          </div>

          {/* Lead Info */}
          {(lead.phone || lead.email) && (
            <div className="bg-[var(--background)] rounded-xl p-3 text-sm">
              <p className="text-gray-400 mb-1">Contact details will be added:</p>
              {lead.phone && <p>📞 {lead.phone}</p>}
              {lead.email && <p>✉️ {lead.email}</p>}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-[var(--border)]">
          <button
            onClick={handleBook}
            className="w-full py-3 bg-green-600 hover:bg-green-700 rounded-xl font-medium flex items-center justify-center gap-2 transition-colors"
          >
            <Check className="w-5 h-5" />
            Add to Google Calendar
            <ExternalLink className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
