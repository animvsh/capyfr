'use client';

import { useState } from 'react';
import { X, Send, Loader2, Mail, Copy, Check, ExternalLink } from 'lucide-react';
import type { DeduplicatedLead } from '@/types';
import { cn } from '@/lib/utils';

interface EmailComposerProps {
  lead: DeduplicatedLead;
  isOpen: boolean;
  onClose: () => void;
  onSent: (method: 'copy' | 'mailto') => void;
}

export function EmailComposer({ lead, isOpen, onClose, onSent }: EmailComposerProps) {
  const [subject, setSubject] = useState(`Partnership opportunity with ${lead.name}`);
  const [body, setBody] = useState(
    `Hi,\n\nI came across ${lead.name} and was impressed by your work.\n\nI'd love to discuss how we might collaborate.\n\nBest regards`
  );
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const copyEmailContent = () => {
    const content = `To: ${lead.email}\nSubject: ${subject}\n\n${body}`;
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    onSent('copy');
  };

  const openMailto = () => {
    const mailto = `mailto:${lead.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.open(mailto, '_blank');
    onSent('mailto');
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
      <div className="relative bg-[var(--card)] border border-[var(--border)] rounded-2xl w-full max-w-lg overflow-hidden animate-slide-up">
        {/* Header */}
        <div className="p-4 border-b border-[var(--border)] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-600/20 flex items-center justify-center">
              <Mail className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <h3 className="font-semibold">Compose Email</h3>
              <p className="text-sm text-gray-400">{lead.email}</p>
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
          {/* To */}
          <div>
            <label className="block text-sm font-medium text-gray-400 mb-1">To</label>
            <div className="px-4 py-2.5 bg-[var(--background)] border border-[var(--border)] rounded-xl text-gray-300">
              {lead.email}
            </div>
          </div>

          {/* Subject */}
          <div>
            <label className="block text-sm font-medium text-gray-400 mb-1">Subject</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-4 py-2.5 bg-[var(--background)] border border-[var(--border)] rounded-xl focus:outline-none focus:border-blue-500"
              placeholder="Email subject"
            />
          </div>

          {/* Body */}
          <div>
            <label className="block text-sm font-medium text-gray-400 mb-1">Message</label>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={6}
              className="w-full px-4 py-3 bg-[var(--background)] border border-[var(--border)] rounded-xl focus:outline-none focus:border-blue-500 resize-none"
              placeholder="Write your message..."
            />
          </div>

          {/* Templates */}
          <div className="flex gap-2 flex-wrap">
            <span className="text-xs text-gray-500">Quick templates:</span>
            <button
              onClick={() => setBody(`Hi,\n\nI'm reaching out because I found ${lead.name} while researching businesses in your area.\n\nWould you be open to a quick call this week?\n\nBest regards`)}
              className="text-xs text-blue-400 hover:underline"
            >
              Intro
            </button>
            <button
              onClick={() => setBody(`Hi,\n\nFollowing up on my previous message about ${lead.name}.\n\nI'd still love to connect if you have a few minutes.\n\nThanks!`)}
              className="text-xs text-blue-400 hover:underline"
            >
              Follow-up
            </button>
            <button
              onClick={() => setBody(`Hi,\n\nI have a partnership opportunity that I think would be perfect for ${lead.name}.\n\nCan we schedule a brief call to discuss?\n\nBest`)}
              className="text-xs text-blue-400 hover:underline"
            >
              Partnership
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-[var(--border)] flex gap-3">
          <button
            onClick={copyEmailContent}
            className="flex-1 py-3 bg-[var(--background)] hover:bg-[var(--card-hover)] border border-[var(--border)] rounded-xl font-medium flex items-center justify-center gap-2 transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-5 h-5 text-green-400" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="w-5 h-5" />
                Copy Draft
              </>
            )}
          </button>
          <button
            onClick={openMailto}
            className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 rounded-xl font-medium flex items-center justify-center gap-2 transition-colors"
          >
            <Send className="w-5 h-5" />
            Open in Mail
            <ExternalLink className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
