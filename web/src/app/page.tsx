'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { 
  Search, Zap, Users, Building2, Mail, Phone, Globe, Star, 
  Loader2, CheckCircle, XCircle, Calendar, MessageSquare, Send, X, 
  Copy, Check, Sparkles, PanelRightClose
} from 'lucide-react';
import { discoverLeadsStream } from '@/lib/api';
import type { DeduplicatedLead, DiscoveryState } from '@/types';
import { cn } from '@/lib/utils';
import { BookingModal, EmailComposer } from '@/components';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  leads?: DeduplicatedLead[];
}

export default function Home() {
  const [query, setQuery] = useState('');
  const [state, setState] = useState<DiscoveryState>({
    status: 'idle',
    query: '',
    sources: [],
    leads: [],
    progress: { completed: 0, total: 0 },
  });
  
  // Chat sidebar
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const chatEndRef = useRef<HTMLDivElement>(null);
  
  // Modals
  const [bookingLead, setBookingLead] = useState<DeduplicatedLead | null>(null);
  const [emailLead, setEmailLead] = useState<DeduplicatedLead | null>(null);
  
  // Toast
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
  };

  const handleSearch = useCallback(async () => {
    if (!query.trim()) return;

    setState({
      status: 'discovering',
      query,
      sources: [],
      leads: [],
      progress: { completed: 0, total: 0 },
      startTime: Date.now(),
    });

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: `Find ${query}`,
      timestamp: new Date(),
    };
    setChatMessages(prev => [...prev, userMessage]);
    setChatOpen(true);

    try {
      await discoverLeadsStream(
        query,
        { maxResults: 50, timeout: 45000 },
        {
          onParsed: (parsedQuery) => setState(prev => ({ ...prev, parsedQuery })),
          onSources: (sources, count) => setState(prev => ({ 
            ...prev, sources, progress: { ...prev.progress, total: count } 
          })),
          onLead: (lead) => setState(prev => ({ ...prev, leads: [...prev.leads, lead] })),
          onProgress: (completed, total, source) => setState(prev => ({
            ...prev, progress: { completed, total, currentSource: source }
          })),
          onComplete: (leads) => {
            setState(prev => ({ ...prev, status: 'complete', leads, endTime: Date.now() }));
            const assistantMessage: ChatMessage = {
              id: crypto.randomUUID(),
              role: 'assistant',
              content: `Found ${leads.length} leads. Tap any lead to email or book a call.`,
              timestamp: new Date(),
              leads: leads.slice(0, 5),
            };
            setChatMessages(prev => [...prev, assistantMessage]);
          },
          onError: (error) => {
            setState(prev => ({ ...prev, status: 'error', error }));
            const errorMessage: ChatMessage = {
              id: crypto.randomUUID(),
              role: 'assistant',
              content: `Error: ${error}`,
              timestamp: new Date(),
            };
            setChatMessages(prev => [...prev, errorMessage]);
          },
        }
      );
    } catch (err) {
      setState(prev => ({
        ...prev,
        status: 'error',
        error: err instanceof Error ? err.message : 'Unknown error',
      }));
    }
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSearch();
    }
  };

  const copyAllEmails = () => {
    const emails = state.leads.map(l => l.email).filter(Boolean);
    if (emails.length === 0) {
      showToast('No emails to copy', 'error');
      return;
    }
    navigator.clipboard.writeText(emails.join(', '));
    showToast(`Copied ${emails.length} emails`);
  };

  const handleChatSubmit = () => {
    if (!chatInput.trim()) return;
    
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: chatInput,
      timestamp: new Date(),
    };
    setChatMessages(prev => [...prev, userMessage]);
    
    const input = chatInput.toLowerCase();
    if (input.includes('copy') && input.includes('email')) {
      copyAllEmails();
      setChatInput('');
      return;
    }
    
    setQuery(chatInput);
    setChatInput('');
    setTimeout(() => handleSearch(), 100);
  };

  return (
    <main className="min-h-screen flex flex-col">
      {/* Toast */}
      {toast && (
        <div className={cn(
          "fixed top-4 right-4 z-[100] px-4 py-3 rounded-lg shadow-lg flex items-center gap-2 animate-slide-up",
          toast.type === 'success' ? 'bg-green-600' : 'bg-red-600'
        )}>
          {toast.type === 'success' ? <CheckCircle className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
          <span className="text-sm font-medium">{toast.message}</span>
        </div>
      )}

      {/* Booking Modal */}
      {bookingLead && (
        <BookingModal
          lead={bookingLead}
          isOpen={true}
          onClose={() => setBookingLead(null)}
          onBooked={() => showToast(`Booking created for ${bookingLead.name}`)}
        />
      )}

      {/* Email Composer */}
      {emailLead && (
        <EmailComposer
          lead={emailLead}
          isOpen={true}
          onClose={() => setEmailLead(null)}
          onSent={(method) => showToast(method === 'copy' ? 'Email draft copied!' : 'Opening email app...')}
        />
      )}

      {/* Header */}
      <header className="border-b border-[var(--border)] bg-[var(--card)] sticky top-0 z-50 safe-area-top">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
              <Zap className="w-5 h-5 text-white" />
            </div>
            <h1 className="text-lg font-bold">CapyWeb</h1>
          </div>
          
          <div className="flex items-center gap-2">
            {state.leads.length > 0 && (
              <button
                onClick={copyAllEmails}
                className="px-3 py-2 text-sm bg-[var(--background)] border border-[var(--border)] rounded-lg hover:bg-[var(--card-hover)] transition-colors flex items-center gap-2"
              >
                <Copy className="w-4 h-4" />
                <span className="hidden sm:inline">Copy Emails</span>
              </button>
            )}
            <button
              onClick={() => setChatOpen(!chatOpen)}
              className={cn(
                "p-2 rounded-lg transition-colors",
                chatOpen ? "bg-blue-600" : "bg-[var(--background)] border border-[var(--border)] hover:bg-[var(--card-hover)]"
              )}
            >
              {chatOpen ? <PanelRightClose className="w-5 h-5" /> : <MessageSquare className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden">
        {/* Main Content */}
        <div className={cn(
          "flex-1 overflow-y-auto transition-all duration-300",
          chatOpen ? "mr-0 md:mr-80" : ""
        )}>
          {/* Search Section */}
          <section className="max-w-3xl mx-auto px-4 py-8">
            <div className="text-center mb-6">
              <h2 className="text-2xl sm:text-3xl font-bold mb-2">Find Business Leads</h2>
              <p className="text-sm text-gray-400">Search any business + location</p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1 relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="plumbers in San Francisco"
                  className="w-full pl-12 pr-4 py-3.5 bg-[var(--card)] border border-[var(--border)] rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  disabled={state.status === 'discovering'}
                />
              </div>
              <button
                onClick={handleSearch}
                disabled={state.status === 'discovering' || !query.trim()}
                className="px-6 py-3.5 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 disabled:cursor-not-allowed rounded-xl font-medium transition-colors flex items-center justify-center gap-2"
              >
                {state.status === 'discovering' ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <>
                    <Sparkles className="w-5 h-5" />
                    Search
                  </>
                )}
              </button>
            </div>

            <div className="flex gap-2 flex-wrap justify-center mt-3">
              <span className="text-xs text-gray-500">Try:</span>
              {['plumbers Miami', 'restaurants NYC', 'dentists Austin'].map((example) => (
                <button
                  key={example}
                  onClick={() => setQuery(example)}
                  className="text-xs text-blue-400 hover:text-blue-300"
                >
                  {example}
                </button>
              ))}
            </div>
          </section>

          {/* Progress */}
          {state.status === 'discovering' && (
            <section className="max-w-3xl mx-auto px-4 pb-6">
              <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4">
                <div className="flex items-center gap-3 mb-3">
                  <div className="relative">
                    <div className="w-3 h-3 bg-blue-500 rounded-full" />
                    <div className="absolute inset-0 w-3 h-3 bg-blue-500 rounded-full animate-pulse-ring" />
                  </div>
                  <span className="font-medium">Discovering...</span>
                  {state.leads.length > 0 && (
                    <span className="text-green-400 text-sm">{state.leads.length} found</span>
                  )}
                </div>
                {state.progress.total > 0 && (
                  <div className="h-2 bg-[var(--border)] rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-blue-500 transition-all duration-300"
                      style={{ width: `${(state.progress.completed / state.progress.total) * 100}%` }}
                    />
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Results */}
          {(state.status === 'complete' || state.leads.length > 0) && (
            <section className="max-w-7xl mx-auto px-4 pb-12">
              <div className="flex items-center gap-3 mb-4">
                {state.status === 'complete' ? (
                  <CheckCircle className="w-5 h-5 text-green-400" />
                ) : (
                  <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
                )}
                <h3 className="text-lg font-semibold">{state.leads.length} Leads</h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {state.leads.map((lead, index) => (
                  <LeadCard 
                    key={lead.id} 
                    lead={lead} 
                    index={index}
                    onBook={() => setBookingLead(lead)}
                    onEmail={() => setEmailLead(lead)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Error */}
          {state.status === 'error' && (
            <section className="max-w-3xl mx-auto px-4 pb-12">
              <div className="bg-red-900/20 border border-red-800 rounded-xl p-4 flex items-start gap-3">
                <XCircle className="w-5 h-5 text-red-400 flex-shrink-0" />
                <div>
                  <h3 className="font-medium text-red-400">Search failed</h3>
                  <p className="text-sm text-gray-400 mt-1">{state.error}</p>
                </div>
              </div>
            </section>
          )}

          {/* Empty state */}
          {state.status === 'idle' && state.leads.length === 0 && (
            <section className="max-w-3xl mx-auto px-4 pb-12">
              <div className="grid grid-cols-3 gap-4">
                <FeatureCard icon={<Search className="w-6 h-6" />} title="Smart Search" />
                <FeatureCard icon={<Building2 className="w-6 h-6" />} title="Multi-Source" />
                <FeatureCard icon={<Users className="w-6 h-6" />} title="Deduplicated" />
              </div>
            </section>
          )}
        </div>

        {/* Chat Sidebar */}
        <div className={cn(
          "fixed inset-y-0 right-0 w-full sm:w-80 bg-[var(--card)] border-l border-[var(--border)] transform transition-transform duration-300 z-40 flex flex-col",
          chatOpen ? "translate-x-0" : "translate-x-full"
        )}>
          <div className="p-4 border-b border-[var(--border)] flex items-center justify-between safe-area-top">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-blue-400" />
              <span className="font-semibold">Chat</span>
            </div>
            <button onClick={() => setChatOpen(false)} className="p-2 hover:bg-[var(--background)] rounded-lg">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {chatMessages.length === 0 && (
              <div className="text-center text-gray-500 py-8">
                <MessageSquare className="w-10 h-10 mx-auto mb-2 opacity-50" />
                <p className="text-sm">Start a search to chat</p>
              </div>
            )}
            
            {chatMessages.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  "max-w-[85%] rounded-xl p-3",
                  msg.role === 'user' ? "bg-blue-600 ml-auto" : "bg-[var(--background)]"
                )}
              >
                <p className="text-sm">{msg.content}</p>
                
                {msg.leads && msg.leads.length > 0 && (
                  <div className="mt-2 space-y-2">
                    {msg.leads.map((lead) => (
                      <div key={lead.id} className="bg-[var(--card)] rounded-lg p-2 text-xs">
                        <p className="font-medium truncate">{lead.name}</p>
                        <div className="flex gap-2 mt-1">
                          <button onClick={() => setEmailLead(lead)} className="text-blue-400 hover:underline flex items-center gap-1">
                            <Mail className="w-3 h-3" /> Email
                          </button>
                          <button onClick={() => setBookingLead(lead)} className="text-green-400 hover:underline flex items-center gap-1">
                            <Calendar className="w-3 h-3" /> Book
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>

          <div className="p-4 border-t border-[var(--border)] safe-area-bottom">
            <div className="flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleChatSubmit()}
                placeholder="Search or command..."
                className="flex-1 px-4 py-2.5 bg-[var(--background)] border border-[var(--border)] rounded-lg text-sm focus:outline-none focus:border-blue-500"
              />
              <button
                onClick={handleChatSubmit}
                disabled={!chatInput.trim()}
                className="p-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 rounded-lg"
              >
                <Send className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

interface LeadCardProps {
  lead: DeduplicatedLead;
  index: number;
  onBook: () => void;
  onEmail: () => void;
}

function LeadCard({ lead, index, onBook, onEmail }: LeadCardProps) {
  const [copied, setCopied] = useState(false);

  const copyEmail = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (lead.email) {
      navigator.clipboard.writeText(lead.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div 
      className="lead-enter bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 hover:border-gray-600 transition-all"
      style={{ animationDelay: `${index * 30}ms` }}
    >
      <div className="flex items-start justify-between mb-3">
        <div className="flex-1 min-w-0">
          <h4 className="font-semibold text-white truncate">{lead.name}</h4>
          {lead.categories?.[0] && (
            <p className="text-xs text-gray-400 truncate">{lead.categories[0]}</p>
          )}
        </div>
        {lead.rating && (
          <div className="flex items-center gap-1 ml-2">
            <Star className="w-4 h-4 text-yellow-400 fill-yellow-400" />
            <span className="text-sm">{lead.rating.toFixed(1)}</span>
          </div>
        )}
      </div>

      <div className="space-y-1.5 mb-3 text-sm">
        {lead.phone && (
          <a href={`tel:${lead.phone}`} className="flex items-center gap-2 text-gray-300 hover:text-white">
            <Phone className="w-3.5 h-3.5 text-green-400" />
            <span className="truncate">{lead.phone}</span>
          </a>
        )}
        {lead.email && (
          <div className="flex items-center gap-2 text-gray-300">
            <Mail className="w-3.5 h-3.5 text-blue-400" />
            <span className="truncate flex-1">{lead.email}</span>
            <button onClick={copyEmail} className="p-1 hover:bg-[var(--background)] rounded">
              {copied ? <Check className="w-3.5 h-3.5 text-green-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        )}
        {lead.website && (
          <a href={lead.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-gray-300 hover:text-white">
            <Globe className="w-3.5 h-3.5 text-purple-400" />
            <span className="truncate">{lead.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}</span>
          </a>
        )}
      </div>

      <div className="flex gap-2 pt-3 border-t border-[var(--border)]">
        <button
          onClick={onEmail}
          disabled={!lead.email}
          className="flex-1 px-3 py-2 bg-blue-600/20 hover:bg-blue-600/30 disabled:opacity-50 rounded-lg text-sm text-blue-400 flex items-center justify-center gap-1"
        >
          <Mail className="w-4 h-4" /> Email
        </button>
        <button
          onClick={onBook}
          className="flex-1 px-3 py-2 bg-green-600/20 hover:bg-green-600/30 rounded-lg text-sm text-green-400 flex items-center justify-center gap-1"
        >
          <Calendar className="w-4 h-4" /> Book
        </button>
      </div>
    </div>
  );
}

function FeatureCard({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 text-center">
      <div className="w-12 h-12 rounded-lg bg-blue-600/20 flex items-center justify-center text-blue-400 mx-auto mb-2">
        {icon}
      </div>
      <p className="text-sm font-medium">{title}</p>
    </div>
  );
}
