/**
 * StartSMSDialog - Dialog for starting new SMS conversations
 * Allows entering phone number with country code and optional lead selection
 */

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Loader2, Search, Phone } from 'lucide-react';

interface Lead {
  id: string;
  name: string;
  company: string | null;
  primary_phone: string | null;
  email: string | null;
}

interface StartSMSDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConversationCreated?: (conversationId: string) => void;
}

const COUNTRY_CODES = [
  { code: '+1', country: 'US/CA', flag: '🇺🇸' },
  { code: '+44', country: 'UK', flag: '🇬🇧' },
  { code: '+61', country: 'AU', flag: '🇦🇺' },
  { code: '+91', country: 'IN', flag: '🇮🇳' },
  { code: '+86', country: 'CN', flag: '🇨🇳' },
  { code: '+49', country: 'DE', flag: '🇩🇪' },
  { code: '+33', country: 'FR', flag: '🇫🇷' },
  { code: '+81', country: 'JP', flag: '🇯🇵' },
];

export function StartSMSDialog({
  open,
  onOpenChange,
  onConversationCreated,
}: StartSMSDialogProps) {
  const [countryCode, setCountryCode] = useState('+1');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [leadId, setLeadId] = useState<string | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Search leads when query changes
  useEffect(() => {
    const searchLeads = async () => {
      if (searchQuery.length < 2) {
        setLeads([]);
        return;
      }

      setIsSearching(true);
      setError(null);

      try {
        const { data, error: err } = await supabase
          .from('leads')
          .select('id, name, company, primary_phone, email')
          .or(`name.ilike.%${searchQuery}%,email.ilike.%${searchQuery}%,company.ilike.%${searchQuery}%`)
          .limit(10);

        if (err) throw err;
        setLeads(data || []);
      } catch (err: any) {
        console.error('Error searching leads:', err);
        setError(err.message);
      } finally {
        setIsSearching(false);
      }
    };

    const timeoutId = setTimeout(searchLeads, 300);
    return () => clearTimeout(timeoutId);
  }, [searchQuery]);

  // Handle lead selection
  const handleSelectLead = (lead: Lead) => {
    setLeadId(lead.id);
    setSearchQuery(lead.name);

    // Auto-fill phone number if available
    if (lead.primary_phone) {
      const phone = lead.primary_phone.replace(/^\+/, '');
      setPhoneNumber(phone);
    }
  };

  // Format phone to E.164
  const formatE164 = (phone: string, code: string): string => {
    const cleaned = phone.replace(/\D/g, '');
    return `${code}${cleaned}`;
  };

  // Validate phone number
  const validatePhone = (phone: string): boolean => {
    const cleaned = phone.replace(/\D/g, '');
    // US/Canada numbers should be 10 digits
    if (countryCode === '+1') {
      return cleaned.length === 10;
    }
    // Other countries - at least 7 digits, max 15
    return cleaned.length >= 7 && cleaned.length <= 15;
  };

  // Create conversation
  const handleCreate = async () => {
    setError(null);

    if (!validatePhone(phoneNumber)) {
      setError('Please enter a valid phone number');
      return;
    }

    const formattedPhone = formatE164(phoneNumber, countryCode);

    setIsCreating(true);

    try {
      // If no lead selected but name matches, try to find existing lead
      let finalLeadId = leadId;
      if (!finalLeadId && searchQuery) {
        const { data: existingLead } = await supabase
          .from('leads')
          .select('id')
          .ilike('name', `%${searchQuery}%`)
          .limit(1)
          .single();

        if (existingLead) {
          finalLeadId = existingLead.id;
        }
      }

      // Send initial message via sms-send (creates conversation)
      const { data, error: err } = await supabase.functions.invoke('sms-send', {
        body: {
          phone_number: formattedPhone,
          lead_id: finalLeadId,
          message: '', // Empty message just creates conversation
          action: 'create',
        },
      });

      if (err) throw err;

      // Close dialog and notify parent
      onOpenChange(false);
      if (data?.conversation_id) {
        onConversationCreated?.(data.conversation_id);
      }

      // Reset form
      setPhoneNumber('');
      setLeadId(null);
      setSearchQuery('');
      setCountryCode('+1');
    } catch (err: any) {
      console.error('Error creating conversation:', err);
      setError(err.message || 'Failed to create conversation');
    } finally {
      setIsCreating(false);
    }
  };

  const isValid = validatePhone(phoneNumber);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Start New SMS Conversation</DialogTitle>
          <DialogDescription>
            Enter a phone number to start a new SMS conversation. Optionally select a lead to associate with it.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Phone Number Input */}
          <div className="space-y-2">
            <Label htmlFor="phone">Phone Number</Label>
            <div className="flex gap-2">
              <Select value={countryCode} onValueChange={setCountryCode}>
                <SelectTrigger className="w-[100px]">
                  <SelectValue>
                    {COUNTRY_CODES.find(c => c.code === countryCode)?.flag} {countryCode}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {COUNTRY_CODES.map(c => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.flag} {c.code} ({c.country})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                id="phone"
                type="tel"
                placeholder="555-123-4567"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                className="flex-1"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && isValid) {
                    handleCreate();
                  }
                }}
              />
            </div>
            {phoneNumber && !isValid && (
              <p className="text-xs text-destructive">
                Please enter a valid phone number
              </p>
            )}
          </div>

          {/* Lead Search */}
          <div className="space-y-2">
            <Label htmlFor="lead">Associated Lead (Optional)</Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="lead"
                placeholder="Search by name, email, or company..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
              {isSearching && (
                <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
              )}
            </div>

            {/* Search Results */}
            {leads.length > 0 && (
              <div className="mt-2 max-h-40 overflow-y-auto rounded-md border border-border bg-background">
                {leads.map((lead) => (
                  <button
                    key={lead.id}
                    type="button"
                    onClick={() => handleSelectLead(lead)}
                    className="w-full px-3 py-2 text-left hover:bg-muted/50 flex items-center justify-between transition-colors"
                  >
                    <div>
                      <div className="font-medium">{lead.name}</div>
                      {lead.company && (
                        <div className="text-xs text-muted-foreground">{lead.company}</div>
                      )}
                    </div>
                    {lead.primary_phone && (
                      <div className="text-xs text-muted-foreground flex items-center gap-1">
                        <Phone className="h-3 w-3" />
                        {lead.primary_phone}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            )}

            {searchQuery.length >= 2 && leads.length === 0 && !isSearching && (
              <p className="text-xs text-muted-foreground">No leads found matching your search</p>
            )}
          </div>

          {/* Error Display */}
          {error && (
            <div className="rounded-md bg-destructive/10 p-3">
              <p className="text-sm text-destructive">{error}</p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleCreate}
            disabled={!isValid || isCreating}
          >
            {isCreating ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Creating...
              </>
            ) : (
              'Start Conversation'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default StartSMSDialog;
