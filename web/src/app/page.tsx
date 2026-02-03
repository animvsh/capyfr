'use client';

import { useState, useCallback } from 'react';
import { Search, Zap, Users, Building2, Mail, Phone, Globe, Star, ExternalLink, Loader2, CheckCircle, XCircle } from 'lucide-react';
import { discoverLeadsStream } from '@/lib/api';
import type { DeduplicatedLead, ParsedQuery, DiscoveryState } from '@/types';
import { cn } from '@/lib/utils';

export default function Home() {
  const [query, setQuery] = useState('');
  const [state, setState] = useState<DiscoveryState>({
    status: 'idle',
    query: '',
    sources: [],
    leads: [],
    progress: { completed: 0, total: 0 },
  });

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
          },
          onError: (error) => {
            setState(prev => ({
              ...prev,
              status: 'error',
              error,
            }));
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

  return (
    <main className="min-h-screen">
      {/* Header */}
      <header className="border-b border-[var(--border)] bg-[var(--card)] sticky top-0 z-50 safe-area-top">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 py-3 sm:py-4 flex items-center gap-2 sm:gap-3">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center flex-shrink-0">
            <Zap className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold truncate">CapyWeb</h1>
            <p className="text-xs sm:text-sm text-gray-400 truncate">Intelligent Lead Discovery</p>
          </div>
        </div>
      </header>

      {/* Search Section */}
      <section className="max-w-4xl mx-auto px-3 sm:px-4 py-6 sm:py-12">
        <div className="text-center mb-6 sm:mb-8">
          <h2 className="text-2xl sm:text-3xl font-bold mb-2 sm:mb-3">Find Business Leads</h2>
          <p className="text-sm sm:text-base text-gray-400 px-2">
            Search for any business type and location. We'll find leads from Google, Yelp, BBB, and more.
          </p>
        </div>

        <div className="relative">
          <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
            <div className="flex-1 relative">
              <Search className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 w-4 h-4 sm:w-5 sm:h-5 text-gray-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="plumbers in San Francisco..."
                className="w-full pl-10 sm:pl-12 pr-4 py-3 sm:py-4 bg-[var(--card)] border border-[var(--border)] rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-all text-base"
                disabled={state.status === 'discovering'}
              />
            </div>
            <button
              onClick={handleSearch}
              disabled={state.status === 'discovering' || !query.trim()}
              className="w-full sm:w-auto px-6 sm:px-8 py-3 sm:py-4 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 disabled:bg-gray-700 disabled:cursor-not-allowed rounded-xl font-medium transition-colors flex items-center justify-center gap-2"
            >
              {state.status === 'discovering' ? (
                <>
                  <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 animate-spin" />
                  <span className="sm:inline">Searching...</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4 sm:w-5 sm:h-5" />
                  <span>Search</span>
                </>
              )}
            </button>
          </div>

          {/* Quick examples */}
          <div className="flex gap-2 mt-3 sm:mt-4 flex-wrap items-center">
            <span className="text-xs sm:text-sm text-gray-500">Try:</span>
            {['plumbers in Miami', 'restaurants near me', 'dentists Austin TX', 'lawyers in NYC'].map((example) => (
              <button
                key={example}
                onClick={() => setQuery(example)}
                className="text-xs sm:text-sm text-blue-400 hover:text-blue-300 active:text-blue-200 transition-colors py-1 px-1"
              >
                {example}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Progress Section */}
      {state.status === 'discovering' && (
        <section className="max-w-4xl mx-auto px-4 pb-8">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="relative">
                <div className="w-3 h-3 bg-blue-500 rounded-full" />
                <div className="absolute inset-0 w-3 h-3 bg-blue-500 rounded-full animate-pulse-ring" />
              </div>
              <span className="font-medium">Discovering leads...</span>
              {state.progress?.currentSource && (
                <span className="text-sm text-gray-400">
                  Currently scraping: {state.progress.currentSource}
                </span>
              )}
            </div>

            {/* Progress bar */}
            {(state.progress?.total ?? 0) > 0 && (
              <div className="mb-4">
                <div className="h-2 bg-[var(--border)] rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-blue-500 transition-all duration-300"
                    style={{ width: `${state.progress?.total ? ((state.progress.completed ?? 0) / state.progress.total) * 100 : 0}%` }}
                  />
                </div>
                <p className="text-sm text-gray-400 mt-2">
                  {state.progress?.completed ?? 0} of {state.progress?.total ?? 0} sources completed
                </p>
              </div>
            )}

            {/* Sources being scraped */}
            {(state.sources?.length ?? 0) > 0 && (
              <div className="flex flex-wrap gap-2">
                {(state.sources || []).map((source) => (
                  <span
                    key={source}
                    className="px-3 py-1 bg-[var(--background)] rounded-full text-sm text-gray-300"
                  >
                    {source}
                  </span>
                ))}
              </div>
            )}

            {/* Live lead count */}
            {(state.leads?.length ?? 0) > 0 && (
              <div className="mt-4 pt-4 border-t border-[var(--border)]">
                <p className="text-sm text-gray-400">
                  <span className="text-green-400 font-medium">{state.leads.length}</span> leads found so far
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Results Section */}
      {(state.status === 'complete' || (state.leads?.length ?? 0) > 0) && (
        <section className="max-w-7xl mx-auto px-3 sm:px-4 pb-8 sm:pb-12">
          {/* Results header */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-0 mb-4 sm:mb-6">
            <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
              {state.status === 'complete' ? (
                <CheckCircle className="w-4 h-4 sm:w-5 sm:h-5 text-green-400 flex-shrink-0" />
              ) : (
                <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 animate-spin text-blue-400 flex-shrink-0" />
              )}
              <h3 className="text-lg sm:text-xl font-semibold">
                {state.leads?.length ?? 0} Leads Found
              </h3>
              {state.parsedQuery && (
                <span className="text-xs sm:text-sm text-gray-400 w-full sm:w-auto">
                  for "{state.parsedQuery?.industry}" in {state.parsedQuery?.location?.city || state.parsedQuery?.location?.state || 'unknown location'}
                </span>
              )}
            </div>
            {state.endTime && state.startTime && (
              <span className="text-xs sm:text-sm text-gray-400">
                Completed in {((state.endTime - state.startTime) / 1000).toFixed(1)}s
              </span>
            )}
          </div>

          {/* Lead cards grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            {(state.leads || []).map((lead, index) => (
              <LeadCard key={lead.id} lead={lead} index={index} />
            ))}
          </div>
        </section>
      )}

      {/* Error State */}
      {state.status === 'error' && (
        <section className="max-w-4xl mx-auto px-4 pb-12">
          <div className="bg-red-900/20 border border-red-800 rounded-xl p-6 flex items-start gap-3">
            <XCircle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
            <div>
              <h3 className="font-medium text-red-400">Search failed</h3>
              <p className="text-sm text-gray-400 mt-1">
                {state.error || 'An unexpected error occurred. Please try again.'}
              </p>
              <button
                onClick={() => setState(prev => ({ ...prev, status: 'idle', error: undefined }))}
                className="mt-3 text-sm text-blue-400 hover:text-blue-300 transition-colors"
              >
                Try again
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Empty state */}
      {state.status === 'idle' && (
        <section className="max-w-4xl mx-auto px-4 pb-12">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <FeatureCard
              icon={<Search className="w-6 h-6" />}
              title="Smart Search"
              description="Natural language queries - just type what you're looking for"
            />
            <FeatureCard
              icon={<Building2 className="w-6 h-6" />}
              title="Multiple Sources"
              description="Google, Yelp, BBB, Chambers of Commerce, and more"
            />
            <FeatureCard
              icon={<Users className="w-6 h-6" />}
              title="Deduplicated Results"
              description="Merged leads from multiple sources for complete data"
            />
          </div>
        </section>
      )}
    </main>
  );
}

function LeadCard({ lead, index }: { lead: DeduplicatedLead; index: number }) {
  return (
    <div 
      className="lead-enter bg-[var(--card)] border border-[var(--border)] rounded-xl p-5 hover:border-gray-600 transition-colors"
      style={{ animationDelay: `${index * 50}ms` }}
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex-1 min-w-0">
          <h4 className="font-semibold text-white truncate">{lead.name}</h4>
          {lead.categories && lead.categories.length > 0 && (
            <p className="text-sm text-gray-400 truncate">{lead.categories[0]}</p>
          )}
        </div>
        {lead.rating && (
          <div className="flex items-center gap-1 ml-2">
            <Star className="w-4 h-4 text-yellow-400 fill-yellow-400" />
            <span className="text-sm font-medium">{lead.rating.toFixed(1)}</span>
            {lead.reviewCount && (
              <span className="text-xs text-gray-500">({lead.reviewCount})</span>
            )}
          </div>
        )}
      </div>

      {/* Contact info */}
      <div className="space-y-2 mb-4">
        {lead.phone && (
          <a href={`tel:${lead.phone}`} className="flex items-center gap-2 text-sm text-gray-300 hover:text-white transition-colors">
            <Phone className="w-4 h-4 text-green-400" />
            {lead.phone}
          </a>
        )}
        {lead.email && (
          <a href={`mailto:${lead.email}`} className="flex items-center gap-2 text-sm text-gray-300 hover:text-white transition-colors">
            <Mail className="w-4 h-4 text-blue-400" />
            {lead.email}
          </a>
        )}
        {lead.website && (
          <a href={lead.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-sm text-gray-300 hover:text-white transition-colors truncate">
            <Globe className="w-4 h-4 text-purple-400" />
            {lead.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}
          </a>
        )}
        {lead.address && (
          <p className="flex items-center gap-2 text-sm text-gray-400">
            <Building2 className="w-4 h-4 text-gray-500" />
            <span className="truncate">{lead.address}{lead.city && `, ${lead.city}`}</span>
          </p>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between pt-3 border-t border-[var(--border)]">
        <div className="flex flex-wrap gap-1">
          {(lead.sources || (lead.source ? [lead.source] : [])).slice(0, 3).map((source) => (
            <span
              key={source}
              className="px-2 py-0.5 bg-[var(--background)] rounded text-xs text-gray-400"
            >
              {source}
            </span>
          ))}
        </div>
        <a
          href={lead.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-400 hover:text-blue-300 transition-colors"
        >
          <ExternalLink className="w-4 h-4" />
        </a>
      </div>
    </div>
  );
}

function FeatureCard({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return (
    <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-6">
      <div className="w-12 h-12 rounded-lg bg-blue-600/20 flex items-center justify-center text-blue-400 mb-4">
        {icon}
      </div>
      <h3 className="font-semibold mb-2">{title}</h3>
      <p className="text-sm text-gray-400">{description}</p>
    </div>
  );
}
