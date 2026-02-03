'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { 
  Search, Zap, Users, Building2, Mail, Phone, Globe, Star, ExternalLink, 
  Loader2, CheckCircle, XCircle, Calendar, MessageSquare, Send, X, 
  ChevronRight, Copy, Check, CalendarPlus, MailPlus, Sparkles, Menu,
  PanelRightClose, PanelRightOpen
} from 'lucide-react';
import { discoverLeadsStream } from '@/lib/api';
import type { DeduplicatedLead, ParsedQuery, DiscoveryState } from '@/types';
import { cn } from '@/lib/utils';

// Chat message type
interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  leads?: DeduplicatedLead[];
  actions?: Array<{ type: 'email' | 'calendar'; lead: DeduplicatedLead }>;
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
  
  // Chat sidebar state
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [selectedLeads, setSelectedLeads] = useState<Set<string>>(new Set());
  const chatEndRef = useRef<HTMLDivElement>(null);
  
  // Toast notifications
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  // Auto-hide toast
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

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

    // Add to chat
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
          onStart: (traceId) => {
            console.log('Started:', traceId);
          },
          onParsed: (parsedQuery) => {
            setState(prev => ({ ...prev, parsedQuery }));
          },
          onSources: (sources, count) => {
            setState(prev => ({ 
              ...prev, 
              sources,
              progress: { ...prev.progress, total: count },
            }));
          },
          onLead: (lead) => {
            setState(prev => ({
              ...prev,
              leads: [...prev.leads, lead],
            }));
          },
          onProgress: (completed, total, source) => {
            setState(prev => ({
              ...prev,
              progress: { completed, total, currentSource: source },
            }));
          },
          onComplete: (leads, processingTimeMs) => {
            setState(prev => ({
              ...prev,
              status: 'complete',
              leads,
              endTime: Date.now(),
            }));
            
            // Add assistant response
            const assistantMessage: ChatMessage = {
              id: crypto.randomUUID(),
              role: 'assistant',
              content: `Found ${leads.length} leads for "${query}". You can select leads to email or schedule a call.`,
              timestamp: new Date(),
              leads: leads.slice(0, 5),
            };
            setChatMessages(prev => [...prev, assistantMessage]);
          },
          onError: (error) => {
            setState(prev => ({
              ...prev,
              status: 'error',
              error,
            }));
            
            const errorMessage: ChatMessage = {
              id: crypto.randomUUID(),
              role: 'assistant',
              content: `Sorry, I encountered an error: ${error}. Please try again.`,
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

  // Toggle lead selection
  const toggleLeadSelection = (leadId: string) => {
    setSelectedLeads(prev => {
      const newSet = new Set(prev);
      if (newSet.has(leadId)) {
        newSet.delete(leadId);
      } else {
        newSet.add(leadId);
      }
      return newSet;
    });
  };

  // Create Google Calendar booking link
  const createCalendarBooking = (lead: DeduplicatedLead) => {
    const title = encodeURIComponent(`Call with ${lead.name}`);
    const details = encodeURIComponent(
      `Meeting with ${lead.name}\n` +
      (lead.phone ? `Phone: ${lead.phone}\n` : '') +
      (lead.email ? `Email: ${lead.email}\n` : '') +
      (lead.website ? `Website: ${lead.website}\n` : '') +
      `\nLead from CapyWeb`
    );
    
    // Default to tomorrow at 10am
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(10, 0, 0, 0);
    const endTime = new Date(tomorrow);
    endTime.setMinutes(endTime.getMinutes() + 30);
    
    const formatDate = (d: Date) => d.toISOString().replace(/-|:|\.\d\d\d/g, '');
    const dates = `${formatDate(tomorrow)}/${formatDate(endTime)}`;
    
    const url = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&details=${details}&dates=${dates}`;
    window.open(url, '_blank');
    setToast({ message: `Calendar event created for ${lead.name}`, type: 'success' });
  };

  // Open email composer
  const composeEmail = (lead: DeduplicatedLead) => {
    if (!lead.email) {
      setToast({ message: 'No email address available for this lead', type: 'error' });
      return;
    }
    
    const subject = encodeURIComponent(`Reaching out from CapyWeb`);
    const body = encodeURIComponent(
      `Hi,\n\n` +
      `I found your business ${lead.name} and wanted to reach out.\n\n` +
      `Best regards`
    );
    
    window.open(`mailto:${lead.email}?subject=${subject}&body=${body}`, '_blank');
    setToast({ message: `Opening email to ${lead.email}`, type: 'success' });
  };

  // Bulk actions
  const bulkEmailSelected = () => {
    const selectedLeadsList = state.leads.filter(l => selectedLeads.has(l.id));
    const emails = selectedLeadsList.map(l => l.email).filter(Boolean);
    
    if (emails.length === 0) {
      setToast({ message: 'No email addresses found in selected leads', type: 'error' });
      return;
    }
    
    const subject = encodeURIComponent('Reaching out from CapyWeb');
    window.open(`mailto:${emails.join(',')}?subject=${subject}`, '_blank');
    setToast({ message: `Opening email to ${emails.length} recipients`, type: 'success' });
  };

  // Copy all emails
  const copyAllEmails = () => {
    const emails = state.leads.map(l => l.email).filter(Boolean);
    if (emails.length === 0) {
      setToast({ message: 'No emails to copy', type: 'error' });
      return;
    }
    navigator.clipboard.writeText(emails.join(', '));
    setToast({ message: `Copied ${emails.length} emails to clipboard`, type: 'success' });
  };

  // Chat actions
  const handleChatSubmit = () => {
    if (!chatInput.trim()) return;
    
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: chatInput,
      timestamp: new Date(),
    };
    setChatMessages(prev => [...prev, userMessage]);
    
    // Simple command parsing
    const input = chatInput.toLowerCase();
    if (input.includes('email') && input.includes('all')) {
      bulkEmailSelected();
    } else if (input.includes('copy') && input.includes('email')) {
      copyAllEmails();
    } else {
      // Treat as a new search
      setQuery(chatInput);
      setChatInput('');
      setTimeout(() => handleSearch(), 100);
      return;
    }
    
    setChatInput('');
  };

  return (
    <main className="min-h-screen flex flex-col">
      {/* Toast Notification */}
      {toast && (
        <div className={cn(
          "fixed top-4 right-4 z-[100] px-4 py-3 rounded-lg shadow-lg flex items-center gap-2 animate-slide-up",
          toast.type === 'success' ? 'bg-green-600' : 'bg-red-600'
        )}>
          {toast.type === 'success' ? <CheckCircle className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
          <span className="text-sm font-medium">{toast.message}</span>
        </div>
      )}

      {/* Header */}
      <header className="border-b border-[var(--border)] bg-[var(--card)] sticky top-0 z-50 safe-area-top">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center flex-shrink-0">
              <Zap className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold truncate">CapyWeb</h1>
              <p className="text-xs text-gray-400 hidden sm:block">Lead Discovery</p>
            </div>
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
          chatOpen ? "mr-0 md:mr-80 lg:mr-96" : ""
        )}>
          {/* Search Section */}
          <section className="max-w-4xl mx-auto px-4 py-8 sm:py-12">
            <div className="text-center mb-6 sm:mb-8">
              <h2 className="text-2xl sm:text-3xl font-bold mb-2 sm:mb-3">Find Business Leads</h2>
              <p className="text-sm sm:text-base text-gray-400 max-w-md mx-auto">
                Search any business type + location. We scan Google, Yelp, BBB & more.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="flex-1 relative">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="plumbers in San Francisco, dentists Austin TX"
                    className="w-full pl-12 pr-4 py-3.5 sm:py-4 bg-[var(--card)] border border-[var(--border)] rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-all"
                    disabled={state.status === 'discovering'}
                  />
                </div>
                <button
                  onClick={handleSearch}
                  disabled={state.status === 'discovering' || !query.trim()}
                  className="px-6 sm:px-8 py-3.5 sm:py-4 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 disabled:cursor-not-allowed rounded-xl font-medium transition-colors flex items-center justify-center gap-2"
                >
                  {state.status === 'discovering' ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span className="hidden sm:inline">Searching...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-5 h-5" />
                      Search
                    </>
                  )}
                </button>
              </div>

              {/* Quick examples */}
              <div className="flex gap-2 flex-wrap justify-center">
                <span className="text-xs sm:text-sm text-gray-500">Try:</span>
                {['plumbers in Miami', 'restaurants NYC', 'dentists Austin TX'].map((example) => (
                  <button
                    key={example}
                    onClick={() => setQuery(example)}
                    className="text-xs sm:text-sm text-blue-400 hover:text-blue-300 transition-colors"
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Progress Section */}
          {state.status === 'discovering' && (
            <section className="max-w-4xl mx-auto px-4 pb-6">
              <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 sm:p-6">
                <div className="flex items-center gap-3 mb-4">
                  <div className="relative">
                    <div className="w-3 h-3 bg-blue-500 rounded-full" />
                    <div className="absolute inset-0 w-3 h-3 bg-blue-500 rounded-full animate-pulse-ring" />
                  </div>
                  <span className="font-medium">Discovering leads...</span>
                </div>

                {(state.progress?.total ?? 0) > 0 && (
                  <div className="mb-4">
                    <div className="h-2 bg-[var(--border)] rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-blue-500 transition-all duration-300"
                        style={{ width: `${state.progress?.total ? ((state.progress.completed ?? 0) / state.progress.total) * 100 : 0}%` }}
                      />
                    </div>
                    <p className="text-xs sm:text-sm text-gray-400 mt-2">
                      {state.progress?.completed ?? 0} of {state.progress?.total ?? 0} sources
                    </p>
                  </div>
                )}

                {(state.leads?.length ?? 0) > 0 && (
                  <p className="text-sm text-gray-400">
                    <span className="text-green-400 font-medium">{state.leads.length}</span> leads found
                  </p>
                )}
              </div>
            </section>
          )}

          {/* Results Section */}
          {(state.status === 'complete' || (state.leads?.length ?? 0) > 0) && (
            <section className="max-w-7xl mx-auto px-4 pb-12">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 sm:mb-6 gap-3">
                <div className="flex items-center gap-3">
                  {state.status === 'complete' ? (
                    <CheckCircle className="w-5 h-5 text-green-400" />
                  ) : (
                    <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
                  )}
                  <h3 className="text-lg sm:text-xl font-semibold">
                    {state.leads?.length ?? 0} Leads
                  </h3>
                </div>
                
                {selectedLeads.size > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-gray-400">{selectedLeads.size} selected</span>
                    <button
                      onClick={bulkEmailSelected}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 rounded-lg text-sm flex items-center gap-1"
                    >
                      <MailPlus className="w-4 h-4" />
                      Email All
                    </button>
                  </div>
                )}
              </div>

              {/* Lead cards grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                {(state.leads || []).map((lead, index) => (
                  <LeadCard 
                    key={lead.id} 
                    lead={lead} 
                    index={index}
                    selected={selectedLeads.has(lead.id)}
                    onToggleSelect={() => toggleLeadSelection(lead.id)}
                    onCalendar={() => createCalendarBooking(lead)}
                    onEmail={() => composeEmail(lead)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Error State */}
          {state.status === 'error' && (
            <section className="max-w-4xl mx-auto px-4 pb-12">
              <div className="bg-red-900/20 border border-red-800 rounded-xl p-4 sm:p-6 flex items-start gap-3">
                <XCircle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-medium text-red-400">Search failed</h3>
                  <p className="text-sm text-gray-400 mt-1">{state.error}</p>
                  <button
                    onClick={() => setState(prev => ({ ...prev, status: 'idle', error: undefined }))}
                    className="mt-3 text-sm text-blue-400 hover:text-blue-300"
                  >
                    Try again
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Empty state */}
          {state.status === 'idle' && state.leads.length === 0 && (
            <section className="max-w-4xl mx-auto px-4 pb-12">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
                <FeatureCard
                  icon={<Search className="w-6 h-6" />}
                  title="Smart Search"
                  description="Natural language queries"
                />
                <FeatureCard
                  icon={<Building2 className="w-6 h-6" />}
                  title="Multiple Sources"
                  description="Google, Yelp, BBB & more"
                />
                <FeatureCard
                  icon={<Users className="w-6 h-6" />}
                  title="Deduplicated"
                  description="Merged results for complete data"
                />
              </div>
            </section>
          )}
        </div>

        {/* Chat Sidebar */}
        <div className={cn(
          "fixed inset-y-0 right-0 w-full sm:w-80 lg:w-96 bg-[var(--card)] border-l border-[var(--border)] transform transition-transform duration-300 z-40 flex flex-col",
          chatOpen ? "translate-x-0" : "translate-x-full"
        )}>
          {/* Chat Header */}
          <div className="p-4 border-b border-[var(--border)] flex items-center justify-between safe-area-top">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-blue-400" />
              <span className="font-semibold">Chat</span>
            </div>
            <button
              onClick={() => setChatOpen(false)}
              className="p-2 hover:bg-[var(--background)] rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Chat Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {chatMessages.length === 0 && (
              <div className="text-center text-gray-500 py-8">
                <MessageSquare className="w-12 h-12 mx-auto mb-3 opacity-50" />
                <p className="text-sm">Start a search to see results here</p>
                <p className="text-xs mt-1">You can also type commands like &quot;email all&quot; or &quot;copy emails&quot;</p>
              </div>
            )}
            
            {chatMessages.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  "max-w-[85%] rounded-xl p-3",
                  msg.role === 'user' 
                    ? "bg-blue-600 ml-auto" 
                    : "bg-[var(--background)]"
                )}
              >
                <p className="text-sm">{msg.content}</p>
                
                {msg.leads && msg.leads.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {msg.leads.map((lead) => (
                      <div key={lead.id} className="bg-[var(--card)] rounded-lg p-2 text-xs">
                        <p className="font-medium truncate">{lead.name}</p>
                        <div className="flex gap-2 mt-1">
                          <button
                            onClick={() => composeEmail(lead)}
                            className="text-blue-400 hover:underline flex items-center gap-1"
                          >
                            <Mail className="w-3 h-3" />
                            Email
                          </button>
                          <button
                            onClick={() => createCalendarBooking(lead)}
                            className="text-green-400 hover:underline flex items-center gap-1"
                          >
                            <Calendar className="w-3 h-3" />
                            Book
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                
                <p className="text-[10px] text-gray-400 mt-1">
                  {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>

          {/* Chat Input */}
          <div className="p-4 border-t border-[var(--border)] safe-area-bottom">
            <div className="flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleChatSubmit()}
                placeholder="Search or type a command..."
                className="flex-1 px-4 py-2.5 bg-[var(--background)] border border-[var(--border)] rounded-lg text-sm focus:outline-none focus:border-blue-500"
              />
              <button
                onClick={handleChatSubmit}
                disabled={!chatInput.trim()}
                className="p-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 rounded-lg transition-colors"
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
  selected: boolean;
  onToggleSelect: () => void;
  onCalendar: () => void;
  onEmail: () => void;
}

function LeadCard({ lead, index, selected, onToggleSelect, onCalendar, onEmail }: LeadCardProps) {
  const [copied, setCopied] = useState(false);

  const copyEmail = () => {
    if (lead.email) {
      navigator.clipboard.writeText(lead.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div 
      className={cn(
        "lead-enter bg-[var(--card)] border rounded-xl p-4 hover:border-gray-600 transition-all cursor-pointer",
        selected ? "border-blue-500 ring-1 ring-blue-500/50" : "border-[var(--border)]"
      )}
      style={{ animationDelay: `${index * 30}ms` }}
      onClick={onToggleSelect}
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex-1 min-w-0">
          <h4 className="font-semibold text-white truncate text-sm sm:text-base">{lead.name}</h4>
          {lead.categories && lead.categories.length > 0 && (
            <p className="text-xs sm:text-sm text-gray-400 truncate">{lead.categories[0]}</p>
          )}
        </div>
        {lead.rating && (
          <div className="flex items-center gap-1 ml-2">
            <Star className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-yellow-400 fill-yellow-400" />
            <span className="text-xs sm:text-sm font-medium">{lead.rating.toFixed(1)}</span>
          </div>
        )}
      </div>

      {/* Contact info */}
      <div className="space-y-1.5 mb-3 text-xs sm:text-sm">
        {lead.phone && (
          <a 
            href={`tel:${lead.phone}`} 
            onClick={(e) => e.stopPropagation()}
            className="flex items-center gap-2 text-gray-300 hover:text-white transition-colors"
          >
            <Phone className="w-3.5 h-3.5 text-green-400 flex-shrink-0" />
            <span className="truncate">{lead.phone}</span>
          </a>
        )}
        {lead.email && (
          <div className="flex items-center gap-2 text-gray-300">
            <Mail className="w-3.5 h-3.5 text-blue-400 flex-shrink-0" />
            <span className="truncate flex-1">{lead.email}</span>
            <button
              onClick={(e) => { e.stopPropagation(); copyEmail(); }}
              className="p-1 hover:bg-[var(--background)] rounded transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-green-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        )}
        {lead.website && (
          <a 
            href={lead.website} 
            target="_blank" 
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="flex items-center gap-2 text-gray-300 hover:text-white transition-colors"
          >
            <Globe className="w-3.5 h-3.5 text-purple-400 flex-shrink-0" />
            <span className="truncate">{lead.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}</span>
          </a>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 pt-3 border-t border-[var(--border)]">
        <button
          onClick={(e) => { e.stopPropagation(); onEmail(); }}
          disabled={!lead.email}
          className="flex-1 px-3 py-1.5 bg-blue-600/20 hover:bg-blue-600/30 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg text-xs sm:text-sm text-blue-400 flex items-center justify-center gap-1 transition-colors"
        >
          <MailPlus className="w-3.5 h-3.5" />
          Email
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); onCalendar(); }}
          className="flex-1 px-3 py-1.5 bg-green-600/20 hover:bg-green-600/30 rounded-lg text-xs sm:text-sm text-green-400 flex items-center justify-center gap-1 transition-colors"
        >
          <CalendarPlus className="w-3.5 h-3.5" />
          Book
        </button>
      </div>
    </div>
  );
}

function FeatureCard({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return (
    <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 sm:p-6">
      <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg bg-blue-600/20 flex items-center justify-center text-blue-400 mb-3 sm:mb-4">
        {icon}
      </div>
      <h3 className="font-semibold mb-1 text-sm sm:text-base">{title}</h3>
      <p className="text-xs sm:text-sm text-gray-400">{description}</p>
    </div>
  );
}
