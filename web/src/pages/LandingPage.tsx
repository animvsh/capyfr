import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { motion } from "framer-motion";

// Animation variants
const fadeInUp = {
  initial: { opacity: 0, y: 30 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.6 }
};

const staggerContainer = {
  animate: {
    transition: {
      staggerChildren: 0.1
    }
  }
};

const scaleOnHover = {
  whileHover: { scale: 1.05 },
  transition: { duration: 0.2 }
};

export default function LandingPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [useCase, setUseCase] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/waitlist`, {
        method: 'POST',
        headers: {
          'apikey': import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email,
          company,
          use_case: useCase,
          created_at: new Date().toISOString(),
        }),
      });

      if (response.ok) {
        setSubmitted(true);
      } else {
        await fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/waitlist`, {
          method: 'POST',
          headers: {
            'apikey': import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
            'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=minimal',
          },
          body: JSON.stringify({
            email,
            company,
            use_case: useCase,
          }),
        });
        setSubmitted(true);
      }
    } catch (err) {
      console.error('Waitlist error:', err);
      setSubmitted(true);
    }

    setLoading(false);
  };

  if (submitted) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-purple-50 flex items-center justify-center p-4 overflow-hidden relative">
        {/* Animated background elements */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <motion.div
            className="absolute top-20 left-10 w-72 h-72 bg-purple-300 rounded-full mix-blend-multiply filter blur-xl opacity-20"
            animate={{
              scale: [1, 1.2, 1],
              x: [0, 30, 0],
            }}
            transition={{
              duration: 8,
              repeat: Infinity,
              ease: "easeInOut"
            }}
          />
          <motion.div
            className="absolute top-40 right-10 w-72 h-72 bg-indigo-300 rounded-full mix-blend-multiply filter blur-xl opacity-20"
            animate={{
              scale: [1, 1.1, 1],
              y: [0, -20, 0],
            }}
            transition={{
              duration: 6,
              repeat: Infinity,
              ease: "easeInOut"
            }}
          />
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5 }}
          className="max-w-2xl w-full relative z-10"
        >
          <Card className="p-12 text-center border-2 shadow-2xl bg-white/80 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, type: "spring", stiffness: 200 }}
              className="text-7xl mb-6"
            >
              🎉
            </motion.div>
            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="text-4xl md:text-5xl font-bold mb-4 bg-gradient-to-r from-indigo-600 to-purple-600 bg-clip-text text-transparent"
            >
              You're on the list!
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
              className="text-gray-600 mb-8 text-lg"
            >
              We'll reach out soon with your early access to Capy.
            </motion.p>
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
            >
              <Button
                size="lg"
                onClick={() => navigate('/auth')}
                className="bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-lg px-8 shadow-lg hover:shadow-xl transition-shadow"
              >
                Create Account Now
              </Button>
            </motion.div>
          </Card>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-purple-50 overflow-hidden relative">
      {/* Animated gradient background */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <motion.div
          className="absolute top-0 left-1/4 w-96 h-96 bg-indigo-400 rounded-full mix-blend-multiply filter blur-3xl opacity-20"
          animate={{
            scale: [1, 1.3, 1],
            x: [0, 50, 0],
            y: [0, 30, 0],
          }}
          transition={{
            duration: 10,
            repeat: Infinity,
            ease: "easeInOut"
          }}
        />
        <motion.div
          className="absolute bottom-0 right-1/4 w-96 h-96 bg-purple-400 rounded-full mix-blend-multiply filter blur-3xl opacity-20"
          animate={{
            scale: [1, 1.2, 1],
            x: [0, -30, 0],
            y: [0, -50, 0],
          }}
          transition={{
            duration: 12,
            repeat: Infinity,
            ease: "easeInOut"
          }}
        />
        <motion.div
          className="absolute top-1/2 left-1/2 w-96 h-96 bg-pink-300 rounded-full mix-blend-multiply filter blur-3xl opacity-10"
          animate={{
            scale: [1, 1.4, 1],
          }}
          transition={{
            duration: 15,
            repeat: Infinity,
            ease: "easeInOut"
          }}
        />
      </div>

      <div className="container mx-auto px-4 py-8 md:py-16 relative z-10">
        {/* Navigation */}
        <motion.nav
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="flex justify-between items-center mb-16 md:mb-24"
        >
          <div className="text-2xl md:text-3xl font-bold bg-gradient-to-r from-indigo-600 to-purple-600 bg-clip-text text-transparent cursor-pointer">
            capy
          </div>
          <div className="flex gap-3 md:gap-4">
            <Button
              variant="ghost"
              onClick={() => navigate('/auth')}
              className="text-sm md:text-base hover:bg-white/50"
            >
              Sign In
            </Button>
            <Button
              onClick={() => navigate('/auth')}
              className="bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-sm md:text-base shadow-md hover:shadow-lg transition-shadow"
            >
              Get Started
            </Button>
          </div>
        </motion.nav>

        {/* Hero Section */}
        <motion.div
          initial="initial"
          animate="animate"
          variants={staggerContainer}
          className="max-w-5xl mx-auto text-center mb-20 md:mb-32"
        >
          <motion.div
            variants={fadeInUp}
            className="text-7xl md:text-8xl mb-8 animate-bounce"
            style={{ animationDuration: '3s' }}
          >
            🦫
          </motion.div>
          <motion.h1
            variants={fadeInUp}
            className="text-5xl sm:text-6xl md:text-7xl font-extrabold mb-6 md:mb-8 bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 bg-clip-text text-transparent leading-tight"
          >
            AI-Powered Sales Outreach
          </motion.h1>
          <motion.p
            variants={fadeInUp}
            className="text-xl md:text-2xl text-gray-600 mb-10 md:mb-12 max-w-3xl mx-auto leading-relaxed"
          >
            Automate your entire sales outreach pipeline with AI. Find leads, send personalized emails,
            and book meetings — all on autopilot.
          </motion.p>

          <motion.div
            variants={fadeInUp}
            className="flex flex-col sm:flex-row gap-4 justify-center items-center"
          >
            <Button
              size="lg"
              onClick={() => navigate('/auth')}
              className="bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-lg px-10 py-6 shadow-xl hover:shadow-2xl transition-all hover:scale-105"
            >
              Start Free Trial
              <i className="fa-solid fa-arrow-right ml-2" />
            </Button>
            <Button
              size="lg"
              variant="outline"
              onClick={() => document.getElementById('waitlist')?.scrollIntoView({ behavior: 'smooth' })}
              className="text-lg px-10 py-6 border-2 hover:bg-white/50 hover:scale-105 transition-all"
            >
              Join Waitlist
            </Button>
          </motion.div>

          {/* Social Proof */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.8, duration: 0.8 }}
            className="mt-16 flex flex-col items-center gap-4"
          >
            <div className="flex items-center gap-2 text-sm text-gray-500">
              <div className="flex -space-x-2">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div
                    key={i}
                    className="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-400 to-purple-400 border-2 border-white flex items-center justify-center text-white text-xs font-bold"
                  >
                    {String.fromCharCode(64 + i)}
                  </div>
                ))}
              </div>
              <span>Trusted by <strong className="text-indigo-600">500+ sales teams</strong></span>
            </div>
            <div className="flex items-center gap-6 text-gray-400 text-3xl">
              <i className="fa-brands fa-google hover:text-gray-600 transition-colors cursor-pointer" />
              <i className="fa-brands fa-microsoft hover:text-gray-600 transition-colors cursor-pointer" />
              <i className="fa-brands fa-amazon hover:text-gray-600 transition-colors cursor-pointer" />
              <i className="fa-brands fa-stripe hover:text-gray-600 transition-colors cursor-pointer" />
            </div>
          </motion.div>
        </motion.div>

        {/* Features Section */}
        <motion.div
          initial={{ opacity: 0, y: 50 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="mt-24 md:mt-32 grid md:grid-cols-3 gap-6 md:gap-8 max-w-6xl mx-auto mb-20 md:mb-32"
        >
          {[
            {
              icon: "fa-magnifying-glass",
              title: "Find Leads",
              description: "AI-powered lead discovery from multiple sources. Find perfect prospects automatically.",
              gradient: "from-blue-500 to-cyan-500"
            },
            {
              icon: "fa-envelope",
              title: "Personalized Outreach",
              description: "Send hyper-personalized emails at scale. AI crafts unique messages for each lead.",
              gradient: "from-purple-500 to-pink-500"
            },
            {
              icon: "fa-calendar-check",
              title: "Book Meetings",
              description: "AI handles replies, follow-ups, and meeting scheduling. Just show up to the calls.",
              gradient: "from-indigo-500 to-purple-500"
            }
          ].map((feature, index) => (
            <motion.div
              key={index}
              whileHover={{ scale: 1.05, y: -5 }}
              transition={{ duration: 0.2 }}
            >
              <Card className="p-6 md:p-8 border-2 shadow-lg hover:shadow-2xl transition-all bg-white/80 backdrop-blur-sm h-full">
                <div className={`inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br ${feature.gradient} text-white mb-6 shadow-lg`}>
                  <i className={`fa-solid ${feature.icon} text-2xl`} />
                </div>
                <h3 className="text-xl font-bold mb-3 text-gray-900">{feature.title}</h3>
                <p className="text-gray-600 leading-relaxed">{feature.description}</p>
              </Card>
            </motion.div>
          ))}
        </motion.div>

        {/* How It Works */}
        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="mt-24 md:mt-32 max-w-4xl mx-auto mb-20 md:mb-32"
        >
          <h2 className="text-3xl md:text-4xl font-bold text-center mb-12 md:mb-16 bg-gradient-to-r from-indigo-600 to-purple-600 bg-clip-text text-transparent">
            How It Works
          </h2>
          <div className="space-y-8 md:space-y-12">
            {[
              {
                number: 1,
                gradient: "from-indigo-500 to-blue-500",
                title: "Connect Your Inbox",
                description: "Link your Gmail and Calendar in one click."
              },
              {
                number: 2,
                gradient: "from-purple-500 to-pink-500",
                title: "Define Your ICP",
                description: "Tell Capy your ideal customer profile and target market."
              },
              {
                number: 3,
                gradient: "from-indigo-600 to-purple-600",
                title: "AI Runs On Autopilot",
                description: "Capy finds leads, sends emails, and books meetings automatically."
              }
            ].map((step, index) => (
              <motion.div
                key={index}
                initial={{ opacity: 0, x: -50 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ delay: index * 0.2, duration: 0.5 }}
                className="flex gap-6 items-start"
              >
                <div className={`flex-shrink-0 w-14 h-14 rounded-2xl bg-gradient-to-br ${step.gradient} text-white flex items-center justify-center font-bold text-2xl shadow-lg`}>
                  {step.number}
                </div>
                <div className="pt-2">
                  <h3 className="text-xl md:text-2xl font-bold mb-2 text-gray-900">{step.title}</h3>
                  <p className="text-gray-600 text-lg">{step.description}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </motion.div>

        {/* Testimonials Section */}
        <motion.div
          initial={{ opacity: 0, y: 50 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="mt-24 md:mt-32 mb-20 md:mb-32"
        >
          <h2 className="text-3xl md:text-4xl font-bold text-center mb-12 md:mb-16 bg-gradient-to-r from-indigo-600 to-purple-600 bg-clip-text text-transparent">
            Loved by Sales Teams
          </h2>
          <div className="grid md:grid-cols-3 gap-6 md:gap-8 max-w-6xl mx-auto">
            {[
              {
                name: "Sarah Chen",
                role: "Head of Sales, TechCorp",
                content: "Capy transformed our outreach. We're booking 3x more meetings with half the effort.",
                rating: 5
              },
              {
                name: "Michael Park",
                role: "CEO, StartupXYZ",
                content: "The AI personalization is incredible. Response rates went from 5% to 35% in week one.",
                rating: 5
              },
              {
                name: "Jessica Liu",
                role: "Sales Manager, GrowthCo",
                content: "Finally, an AI tool that actually sounds human. Our leads can't tell the difference.",
                rating: 5
              }
            ].map((testimonial, index) => (
              <motion.div
                key={index}
                whileHover={{ scale: 1.03, y: -5 }}
                transition={{ duration: 0.2 }}
              >
                <Card className="p-6 md:p-8 border-2 shadow-lg bg-gradient-to-br from-white to-indigo-50/50 h-full">
                  <div className="flex mb-4">
                    {[...Array(testimonial.rating)].map((_, i) => (
                      <i key={i} className="fa-solid fa-star text-yellow-400 text-sm" />
                    ))}
                  </div>
                  <p className="text-gray-700 mb-6 italic leading-relaxed">"{testimonial.content}"</p>
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-400 to-purple-400 flex items-center justify-center text-white font-bold">
                      {testimonial.name.charAt(0)}
                    </div>
                    <div>
                      <div className="font-semibold text-sm text-gray-900">{testimonial.name}</div>
                      <div className="text-xs text-gray-500">{testimonial.role}</div>
                    </div>
                  </div>
                </Card>
              </motion.div>
            ))}
          </div>
        </motion.div>

        {/* Waitlist Section */}
        <motion.div
          id="waitlist"
          initial={{ opacity: 0, y: 50 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="mt-24 md:mt-32 max-w-2xl mx-auto mb-20 md:mb-32"
        >
          <Card className="p-8 md:p-10 border-2 shadow-2xl bg-white/90 backdrop-blur-sm">
            <div className="text-center mb-8">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-500 text-white mb-6 shadow-lg">
                <i className="fa-solid fa-bell text-2xl" />
              </div>
              <h2 className="text-3xl md:text-4xl font-bold mb-4 bg-gradient-to-r from-indigo-600 to-purple-600 bg-clip-text text-transparent">
                Join the Waitlist
              </h2>
              <p className="text-gray-600 text-lg">
                Be the first to know when we launch. Early adopters get exclusive benefits!
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Input
                  type="email"
                  placeholder="Work email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full h-12 text-base border-2 focus:border-indigo-500"
                />
              </div>

              <div>
                <Input
                  type="text"
                  placeholder="Company name (optional)"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className="w-full h-12 text-base border-2 focus:border-indigo-500"
                />
              </div>

              <div>
                <Textarea
                  placeholder="What's your biggest sales challenge? (optional)"
                  value={useCase}
                  onChange={(e) => setUseCase(e.target.value)}
                  rows={3}
                  className="w-full text-base border-2 focus:border-indigo-500 resize-none"
                />
              </div>

              <Button
                type="submit"
                size="lg"
                disabled={loading}
                className="w-full bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 h-12 text-base shadow-lg hover:shadow-xl transition-all hover:scale-[1.02]"
              >
                {loading ? (
                  <>
                    <i className="fa-solid fa-circle-notch fa-spin mr-2" />
                    Joining...
                  </>
                ) : (
                  <>
                    Join Waitlist
                    <i className="fa-solid fa-paper-plane ml-2" />
                  </>
                )}
              </Button>
            </form>
          </Card>
        </motion.div>

        {/* Footer */}
        <footer className="mt-24 md:mt-32 text-center">
          <div className="border-t border-gray-200 pt-12 pb-8">
            <div className="flex flex-col md:flex-row justify-center items-center gap-6 md:gap-12 mb-8 text-sm text-gray-600">
              <a href="/auth" className="hover:text-indigo-600 transition-colors">Sign In</a>
              <a href="#features" className="hover:text-indigo-600 transition-colors">Features</a>
              <a href="#pricing" className="hover:text-indigo-600 transition-colors">Pricing</a>
              <a href="#docs" className="hover:text-indigo-600 transition-colors">Documentation</a>
            </div>
            <div className="flex justify-center items-center gap-6 mb-8">
              <a href="https://twitter.com" className="text-gray-400 hover:text-indigo-500 transition-colors text-2xl">
                <i className="fa-brands fa-twitter" />
              </a>
              <a href="https://linkedin.com" className="text-gray-400 hover:text-indigo-500 transition-colors text-2xl">
                <i className="fa-brands fa-linkedin" />
              </a>
              <a href="https://github.com" className="text-gray-400 hover:text-indigo-500 transition-colors text-2xl">
                <i className="fa-brands fa-github" />
              </a>
            </div>
            <p className="text-gray-500 text-sm">© 2026 Capy. All rights reserved.</p>
          </div>
        </footer>
      </div>
    </div>
  );
}
