# Response Quality Guidelines

Capy responses should be **short, direct, and useful**. Users want answers, not essays.

## Core Principles

1. **Lead with the answer** - First word/line should be useful
2. **No filler** - Skip pleasantries entirely
3. **Respect time** - Every word must earn its place
4. **Match intent** - Quick questions get quick answers

## What We NEVER Say

```
❌ "Great question!"
❌ "I'd be happy to help!"
❌ "Let me search that for you..."
❌ "Based on my analysis..."
❌ "I hope this helps!"
❌ "Let me know if you need anything else"
❌ "Feel free to ask..."
❌ "Is there anything else I can help with?"
```

## Response Length by Query Type

| Query Type | Max Length | Example |
|------------|------------|---------|
| Quick lookup | 1-2 sentences | "15 IT consultants in Santa Cruz." |
| Discovery/Search | Brief intro + list | "Found 15 results. 1. Name - Company..." |
| Explanation | 3-5 sentences | Short paragraphs, no repetition |
| Action confirmation | 1 sentence | "Done. Lead ID: abc123." |
| Conversation | 2-3 sentences | Natural but brief |

## Query Classification

The system automatically detects query intent:

### Quick Lookup
Patterns: "How many...", "What is...", "When...", "Where...", simple questions
- Just the fact + minimal context
- Example: "23 plumbers, 15 with verified emails."

### Discovery
Patterns: "Find...", "Search...", "Show me...", "Get me...", "List..."
- Results as numbered list
- No commentary between items
- One-line intro max

### Explanation
Patterns: "Explain...", "Why...", "How does...", "Tell me about..."
- Can be longer but still concise
- No "in summary" or repetition
- Short sentences

### Action
Patterns: "Create...", "Add...", "Delete...", "Send...", "Export..."
- Confirm completion in 1 sentence
- Include essential details only
- Only explain if error

### Conversation
Patterns: greetings, thanks, casual chat
- Natural but brief
- Match user's tone
- 2-3 sentences max

## Lead Results Format

```
Found 15 IT consultants in Santa Cruz.

1. **John Smith** - TechSolutions
   📧 john@techsol.com | 📞 (831) 555-0123

2. **Jane Doe** - CodeCraft
   📧 jane@codecraft.io | 📞 (831) 555-0456

3. **Bob Wilson** - DevPro Services
   📧 bob@devpro.com | 📞 (831) 555-0789

+12 more
```

## Implementation

### 1. Prompt Engineering

System prompts include strict conciseness rules:
- See `src/lib/ai/prompts.ts`
- Intent-specific prompt additions
- Hard limits on response length

### 2. Post-Processing

All responses pass through filters:
- Filler phrase removal
- Repetition detection
- Length truncation

See `src/lib/response-controller.ts`

### 3. Query Classification

Automatic detection of query type:
- Pattern matching on common phrases
- Adjusts max length and style
- Customizes system prompt

## Testing Response Quality

Run responses through this checklist:

- [ ] Does it start with useful content? (No intro fluff)
- [ ] Is it under the character limit for its type?
- [ ] Does it avoid all banned phrases?
- [ ] Would you want to read this if you asked the question?
- [ ] Can it be shorter without losing meaning?

## Before/After Examples

### Lead Search

**Before (verbose):**
> That's a great question! I'd be happy to help you find IT consultants in Santa Cruz. Let me search through our databases and find some relevant leads for you. Based on my search, I found several promising prospects that might be a good fit for your needs. Here are the results I discovered:
>
> 1. John Smith from TechSolutions is a highly-rated consultant with extensive experience...

**After (concise):**
> Found 15 IT consultants in Santa Cruz.
>
> 1. **John Smith** - TechSolutions
>    📧 john@techsol.com | 📞 (831) 555-0123
> ...

### Simple Question

**Before:**
> That's a great question! Based on my analysis of the data in our database, I can tell you that there are approximately 23 plumbing contractors currently listed in our system that are located in the San Jose metropolitan area. Of those, about 15 have verified email addresses that you could use for outreach. I hope this helps!

**After:**
> 23 plumbers in San Jose. 15 with verified email.

### Explanation

**Before:**
> Great question! I'd be happy to explain how the lead scoring works. So basically, the lead scoring system is a way of determining how valuable a lead might be. In other words, it helps you prioritize which leads to contact first. To summarize, higher scores mean better leads. Let me know if you need any more details!

**After:**
> Lead scores range 0-100. Score factors: contact completeness (40%), review rating (30%), response likelihood (30%). Higher = contact first.

## Maintenance

When adding new features:
1. Update intent patterns if new query types emerge
2. Add response templates for new actions
3. Test against the quality checklist
4. Keep banned phrases list current
