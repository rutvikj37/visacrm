import React, { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import {
    ArrowRight, BadgeCheck, Briefcase, Building2, CalendarClock, Check, ChevronRight, Clock, Facebook,
    FileCheck2, GraduationCap, Headphones, Instagram, LogIn, Mail, MapPin, Menu, MessagesSquare, Mic,
    Phone, Plane, PlaneTakeoff, Send, ShieldCheck, Sparkles, Target, X,
} from 'lucide-react'
import { getAgentId } from '@/utils/config'
import useApiCallUtils from '@/hooks/useApiCallUtils'
import { ErrorToast, SuccessToast } from '@/utils/Toaster'
import { phoneInputProps, sanitizePhoneInput } from '@/utils/phone'

// GetVisa.World home page, designed after getvisa.world (orange + black brand, globe emblem).
const ORANGE = '#FF6316'

const BRAND = {
    name: 'GetVisa.World',
    phones: ['+91-99961-00966', '+91-99960-39766', '+91-99963-74399'],
    email: 'getvisa.ynr@gmail.com',
    address: 'SCO 143, Sector-17, HUDA Court Road, Jagadhri, Yamuna Nagar (HR) 135001',
    shortAddress: 'SCO 143, Sector-17, Yamuna Nagar (HR)',
    hours: 'Mon – Sat: 10:00 am – 8:00 pm',
    facebook: 'https://www.facebook.com/profile.php?id=100087502647303',
    instagram: 'https://www.instagram.com/getvisaworld',
}

const tel = (p: string) => `tel:${p.replace(/[^+\d]/g, '')}`

const NAV = [
    { label: 'Home', href: '#top' },
    { label: 'About', href: '#about' },
    { label: 'Visas', href: '#visas' },
    { label: 'Countries', href: '#countries' },
    { label: 'Coaching', href: '#coaching' },
    { label: 'Contact', href: '#contact' },
]

const SLIDES = [
    { kicker: 'Haryana based immigration consultants', title: <>Your Gateway to <span style={{ color: ORANGE }}>Global Education</span> Excellence</> },
    { kicker: 'Student · Work · Tourist · Business', title: <>Get All Your <span style={{ color: ORANGE }}>Immigration</span> Solutions</> },
    { kicker: '15 countries, one trusted team', title: <>Study, Work &amp; Travel <span style={{ color: ORANGE }}>Abroad</span> With Confidence</> },
]

const VISAS = [
    { icon: GraduationCap, title: 'Student Visa', text: 'Course and university selection, offer letters, SOPs and a complete student visa file.' },
    { icon: Briefcase, title: 'Work Permit', text: 'Pathways to skilled work abroad, from job offers to permit applications.' },
    { icon: Building2, title: 'Employment Visa', text: 'Documentation and filing support for employer sponsored visas.' },
    { icon: Plane, title: 'Tourist Visa', text: 'Itineraries, financial documents and appointments for hassle free travel.' },
    { icon: Target, title: 'Business Visa', text: 'Visas for meetings, conferences, trade fairs and business trips.' },
]

const COUNTRIES = [
    ['🇺🇸', 'USA'], ['🇨🇦', 'Canada'], ['🇬🇧', 'United Kingdom'], ['🇦🇺', 'Australia'], ['🇳🇿', 'New Zealand'],
    ['🇩🇪', 'Germany'], ['🇫🇷', 'France'], ['🇩🇰', 'Denmark'], ['🇲🇹', 'Malta'], ['🇨🇾', 'Cyprus'],
    ['🇱🇻', 'Latvia'], ['🇱🇹', 'Lithuania'], ['🇲🇺', 'Mauritius'], ['🇷🇺', 'Russia'], ['🇧🇾', 'Belarus'],
]

const COACHING = [
    { icon: FileCheck2, title: 'IELTS Coaching', text: 'The test you need to work, study or migrate to an English speaking country. Band focused practice with mock tests.' },
    { icon: Headphones, title: 'PTE Coaching', text: 'Pearson Test of English is accepted for global education and many migration visas. Computer based practice included.' },
    { icon: Mic, title: 'Spoken English', text: 'Learn to speak English fluently, naturally and spontaneously with our exclusive spoken English course.' },
]

const STEPS = [
    { icon: MessagesSquare, title: 'Free consultation', text: 'Tell us your goals. We assess your profile at no cost.' },
    { icon: Target, title: 'Right pathway', text: 'We shortlist the country, course or visa that fits you best.' },
    { icon: FileCheck2, title: 'Documents & filing', text: 'We prepare, check and file your application end to end.' },
    { icon: PlaneTakeoff, title: 'Ready to fly', text: 'Visa decision, pre-departure briefing and you are off.' },
]

const fadeUp = {
    initial: { opacity: 0, y: 24 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, margin: '-60px' },
    transition: { duration: 0.5 },
}

const Kicker = ({ children, light = false }: { children: React.ReactNode, light?: boolean }) => (
    <div className={`inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] ${light ? 'text-white/80' : ''}`} style={light ? undefined : { color: ORANGE }}>
        <span className="h-[2px] w-8" style={{ background: ORANGE }} />
        {children}
    </div>
)

const OrangeButton = ({ children, href, onClick, className = '' }: { children: React.ReactNode, href?: string, onClick?: () => void, className?: string }) => {
    const cls = `inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-bold uppercase tracking-wide text-white shadow-[0_10px_30px_-10px_rgba(255,99,22,0.8)] transition hover:brightness-110 active:scale-[0.98] ${className}`
    return href
        ? <a href={href} className={cls} style={{ background: ORANGE }}>{children}</a>
        : <button type="button" onClick={onClick} className={cls} style={{ background: ORANGE }}>{children}</button>
}

const GetVisaLanding = () => {
    const navigate = useNavigate()
    const [slide, setSlide] = useState(0)
    const [menuOpen, setMenuOpen] = useState(false)
    const [scrolled, setScrolled] = useState(false)

    useEffect(() => {
        const id = 'gv-font'
        if (!document.getElementById(id)) {
            const link = document.createElement('link')
            link.id = id
            link.rel = 'stylesheet'
            link.href = 'https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800;900&display=swap'
            document.head.appendChild(link)
        }
        document.title = 'GetVisa.World | Immigration & Study Abroad Consultants, Yamuna Nagar'
        const t = setInterval(() => setSlide(s => (s + 1) % SLIDES.length), 5500)
        const onScroll = () => setScrolled(window.scrollY > 40)
        window.addEventListener('scroll', onScroll)
        return () => { clearInterval(t); window.removeEventListener('scroll', onScroll) }
    }, [])

    const goLogin = () => navigate('/login')

    return (
        <div id="top" className="gv-landing min-h-screen bg-white text-neutral-900 antialiased">
            <style>{`.gv-landing, .gv-landing h1, .gv-landing h2, .gv-landing h3, .gv-landing h4, .gv-landing button, .gv-landing input, .gv-landing select, .gv-landing textarea { font-family: 'Montserrat', ui-sans-serif, system-ui, sans-serif; } html:has(.gv-landing) { scroll-behavior: smooth; }`}</style>
            {/* top bar */}
            <div className="hidden md:block bg-black text-white/80 text-xs">
                <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-2.5">
                    <div className="flex items-center gap-6">
                        <span className="flex items-center gap-2"><MapPin size={14} style={{ color: ORANGE }} />{BRAND.shortAddress}</span>
                        <a href={`mailto:${BRAND.email}`} className="flex items-center gap-2 hover:text-white"><Mail size={14} style={{ color: ORANGE }} />{BRAND.email}</a>
                        <span className="flex items-center gap-2"><Clock size={14} style={{ color: ORANGE }} />{BRAND.hours}</span>
                    </div>
                    <div className="flex items-center gap-4">
                        <span>Hi! How can we help you?</span>
                        <a href={BRAND.facebook} target="_blank" rel="noopener noreferrer" aria-label="Facebook" className="hover:text-white"><Facebook size={15} /></a>
                        <a href={BRAND.instagram} target="_blank" rel="noopener noreferrer" aria-label="Instagram" className="hover:text-white"><Instagram size={15} /></a>
                    </div>
                </div>
            </div>

            {/* header */}
            <header className={`sticky top-0 z-50 bg-white/95 backdrop-blur transition-shadow ${scrolled ? 'shadow-[0_8px_30px_-12px_rgba(0,0,0,0.25)]' : 'border-b border-neutral-100'}`}>
                <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 py-3">
                    <a href="#top" className="flex items-center gap-3 shrink-0" aria-label="GetVisa.World home">
                        <img src="/brands/getvisa/emblem.png" alt="" className="h-11 w-11" />
                        <img src="/brands/getvisa/wordmark.png" alt="GetVisa.World" className="h-7 sm:h-8 w-auto -ml-3 sm:-ml-4 mix-blend-multiply" />
                    </a>
                    <nav className="hidden lg:flex items-center gap-7 text-sm font-semibold">
                        {NAV.map(n => (
                            <a key={n.href} href={n.href} className="relative py-1 text-neutral-800 transition hover:text-[#FF6316] after:absolute after:left-0 after:-bottom-0.5 after:h-[2px] after:w-0 after:bg-[#FF6316] after:transition-all hover:after:w-full">{n.label}</a>
                        ))}
                    </nav>
                    <div className="flex items-center gap-3">
                        <a href={tel(BRAND.phones[0])} className="hidden xl:flex items-center gap-3">
                            <span className="grid h-10 w-10 place-items-center rounded-full text-white" style={{ background: ORANGE }}><Phone size={17} /></span>
                            <span className="leading-tight">
                                <span className="block text-[11px] font-medium text-neutral-500">Talk to an expert</span>
                                <span className="block text-sm font-bold">{BRAND.phones[0]}</span>
                            </span>
                        </a>
                        <button onClick={goLogin} className="hidden sm:inline-flex items-center gap-2 rounded-full border-2 border-black px-4 py-2 text-xs font-bold uppercase tracking-wide transition hover:bg-black hover:text-white">
                            <LogIn size={15} /> Student login
                        </button>
                        <OrangeButton href="#contact" className="hidden md:inline-flex !px-5 !py-2.5 !text-xs">Book appointment</OrangeButton>
                        <button className="lg:hidden grid h-10 w-10 place-items-center rounded-full bg-black text-white" onClick={() => setMenuOpen(o => !o)} aria-label="Menu">
                            {menuOpen ? <X size={18} /> : <Menu size={18} />}
                        </button>
                    </div>
                </div>
                <AnimatePresence>
                    {menuOpen && (
                        <motion.nav initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="lg:hidden overflow-hidden border-t border-neutral-100 bg-white">
                            <div className="flex flex-col px-6 py-4">
                                {NAV.map(n => (
                                    <a key={n.href} href={n.href} onClick={() => setMenuOpen(false)} className="flex items-center justify-between border-b border-neutral-100 py-3 font-semibold">
                                        {n.label}<ChevronRight size={16} style={{ color: ORANGE }} />
                                    </a>
                                ))}
                                <div className="mt-4 flex gap-3">
                                    <button onClick={goLogin} className="flex-1 rounded-full border-2 border-black py-2.5 text-xs font-bold uppercase">Student login</button>
                                    <a href={tel(BRAND.phones[0])} className="flex-1 rounded-full py-2.5 text-center text-xs font-bold uppercase text-white" style={{ background: ORANGE }}>Call now</a>
                                </div>
                            </div>
                        </motion.nav>
                    )}
                </AnimatePresence>
            </header>

            {/* hero */}
            <section className="relative overflow-hidden bg-black text-white">
                <div className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ backgroundImage: 'radial-gradient(#fff 1px, transparent 1px)', backgroundSize: '22px 22px' }} />
                <div className="pointer-events-none absolute -right-40 -top-40 h-[520px] w-[520px] rounded-full blur-3xl opacity-30" style={{ background: ORANGE }} />
                <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-6 pb-36 pt-16 lg:grid-cols-[1.1fr_1fr] lg:pb-44 lg:pt-24">
                    <div>
                        <AnimatePresence mode="wait">
                            <motion.div key={slide} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} transition={{ duration: 0.45 }}>
                                <Kicker light>{SLIDES[slide].kicker}</Kicker>
                                <h1 className="mt-5 text-4xl font-extrabold leading-[1.1] sm:text-5xl lg:text-6xl">{SLIDES[slide].title}</h1>
                            </motion.div>
                        </AnimatePresence>
                        <p className="mt-6 max-w-xl text-base leading-relaxed text-white/70 sm:text-lg">
                            Expert guidance for students, professionals and travellers. From choosing the right course to getting your visa stamped, we handle it all with 100% genuine assistance.
                        </p>
                        <div className="mt-9 flex flex-wrap items-center gap-4">
                            <OrangeButton href="#contact">Free consultation <ArrowRight size={16} /></OrangeButton>
                            <button onClick={goLogin} className="inline-flex items-center gap-2 rounded-full border-2 border-white/30 px-6 py-3 text-sm font-bold uppercase tracking-wide transition hover:border-white">
                                <LogIn size={16} /> Track my application
                            </button>
                        </div>
                        <div className="mt-10 flex items-center gap-2">
                            {SLIDES.map((_, i) => (
                                <button key={i} aria-label={`Slide ${i + 1}`} onClick={() => setSlide(i)} className="h-1.5 rounded-full transition-all" style={{ width: i === slide ? 36 : 14, background: i === slide ? ORANGE : 'rgba(255,255,255,0.3)' }} />
                            ))}
                        </div>
                    </div>

                    <div className="relative mx-auto aspect-square w-full max-w-[460px]">
                        <motion.div className="absolute inset-0 rounded-full border border-dashed border-white/20" animate={{ rotate: 360 }} transition={{ duration: 60, repeat: Infinity, ease: 'linear' }} />
                        <div className="absolute inset-[9%] rounded-full" style={{ background: `radial-gradient(circle at 30% 30%, ${ORANGE}55, transparent 65%)` }} />
                        <motion.img src="/brands/getvisa/emblem.png" alt="GetVisa.World globe" className="absolute inset-[12%] h-[76%] w-[76%] drop-shadow-[0_30px_60px_rgba(255,99,22,0.35)]" animate={{ y: [0, -10, 0] }} transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }} />
                        {[
                            { pos: 'left-0 top-[14%]', flag: '🇨🇦', label: 'Canada' },
                            { pos: 'right-0 top-[22%]', flag: '🇬🇧', label: 'United Kingdom' },
                            { pos: '-left-2 bottom-[22%]', flag: '🇦🇺', label: 'Australia' },
                            { pos: 'right-2 bottom-[12%]', flag: '🇺🇸', label: 'USA' },
                        ].map((b, i) => (
                            <motion.div key={b.label} className={`absolute ${b.pos} flex items-center gap-2 rounded-full bg-white px-3.5 py-2 text-xs font-bold text-neutral-900 shadow-xl`} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1, y: [0, i % 2 ? 6 : -6, 0] }} transition={{ delay: 0.3 + i * 0.15, y: { duration: 4 + i, repeat: Infinity, ease: 'easeInOut' } }}>
                                <span className="text-base">{b.flag}</span>{b.label}
                            </motion.div>
                        ))}
                        <div className="absolute bottom-[38%] -right-3 sm:-right-8 hidden sm:flex items-center gap-2 rounded-2xl px-4 py-3 text-white shadow-xl" style={{ background: ORANGE }}>
                            <BadgeCheck size={22} />
                            <span className="text-xs font-bold leading-tight">Visa<br />approved</span>
                        </div>
                    </div>
                </div>
            </section>

            {/* feature cards */}
            <section className="relative z-10 -mt-24 px-6">
                <div className="mx-auto grid max-w-6xl gap-5 md:grid-cols-3">
                    {[
                        { icon: FileCheck2, title: 'Know More About Visas', text: 'We handle many types of visa, from study to work and travel.', href: '#visas' },
                        { icon: MapPin, title: 'Know More About Countries', text: 'We deal in 15 destinations across the world.', href: '#countries' },
                        { icon: Send, title: 'Apply for Visa', text: 'Contact us freely. Your first consultation is on us.', href: '#contact' },
                    ].map((c, i) => (
                        <motion.a key={c.title} href={c.href} {...fadeUp} transition={{ duration: 0.5, delay: i * 0.1 }} className="group relative overflow-hidden rounded-2xl bg-white p-7 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.3)] ring-1 ring-neutral-100 transition hover:-translate-y-1">
                            <span className="absolute inset-x-0 bottom-0 h-1 origin-left scale-x-0 transition-transform group-hover:scale-x-100" style={{ background: ORANGE }} />
                            <span className="grid h-14 w-14 place-items-center rounded-xl text-white transition group-hover:rotate-6" style={{ background: i === 1 ? '#000' : ORANGE }}><c.icon size={26} /></span>
                            <h3 className="mt-5 text-lg font-bold">{c.title}</h3>
                            <p className="mt-2 text-sm leading-relaxed text-neutral-600">{c.text}</p>
                            <span className="mt-4 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wide" style={{ color: ORANGE }}>Read more <ArrowRight size={14} /></span>
                        </motion.a>
                    ))}
                </div>
            </section>

            {/* about */}
            <section id="about" className="scroll-mt-24 px-6 py-24">
                <div className="mx-auto grid max-w-6xl items-center gap-14 lg:grid-cols-2">
                    <motion.div {...fadeUp} className="relative">
                        <div className="relative aspect-[4/3.4] overflow-hidden rounded-3xl bg-black p-10">
                            <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'radial-gradient(#fff 1px, transparent 1px)', backgroundSize: '18px 18px' }} />
                            <div className="relative grid h-full grid-cols-2 gap-4">
                                {[
                                    { icon: GraduationCap, label: 'Study abroad' },
                                    { icon: Briefcase, label: 'Work permits' },
                                    { icon: Plane, label: 'Tourist visas' },
                                    { icon: FileCheck2, label: 'IELTS & PTE' },
                                ].map((x, i) => (
                                    <div key={x.label} className={`flex flex-col justify-between rounded-2xl p-5 ${i === 0 || i === 3 ? 'text-white' : 'bg-white/10 text-white'}`} style={i === 0 || i === 3 ? { background: ORANGE } : undefined}>
                                        <x.icon size={30} />
                                        <span className="text-sm font-bold">{x.label}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                        <div className="absolute -bottom-6 -right-2 sm:-right-6 rounded-2xl bg-white px-6 py-5 shadow-2xl ring-1 ring-neutral-100">
                            <div className="text-3xl font-extrabold" style={{ color: ORANGE }}>2020</div>
                            <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Guiding students since</div>
                        </div>
                    </motion.div>
                    <motion.div {...fadeUp}>
                        <Kicker>Haryana based immigration consultant agency</Kicker>
                        <h2 className="mt-4 text-3xl font-extrabold leading-tight sm:text-4xl">Your Gateway to Global Education with Expert Visa Solutions</h2>
                        <p className="mt-5 leading-relaxed text-neutral-600">
                            GetVisa.World specialises in guidance and support for students who want to study overseas, whatever their educational background. We help with career counselling, course and university selection, applications, scholarships, visa guidance and pre-departure briefings.
                        </p>
                        <ul className="mt-7 grid gap-3 sm:grid-cols-2">
                            {['Accurate & expert advice', 'Community that keeps growing', '100% genuine assistance', 'Customised approach for every client'].map(t => (
                                <li key={t} className="flex items-center gap-3 font-semibold">
                                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-white" style={{ background: ORANGE }}><Check size={14} strokeWidth={3} /></span>{t}
                                </li>
                            ))}
                        </ul>
                        <div className="mt-9 flex flex-wrap items-center gap-6">
                            <OrangeButton href="#contact">Discover more <ArrowRight size={16} /></OrangeButton>
                            <a href={tel(BRAND.phones[0])} className="flex items-center gap-3">
                                <span className="grid h-12 w-12 place-items-center rounded-full bg-black text-white"><Phone size={18} /></span>
                                <span className="leading-tight"><span className="block text-xs text-neutral-500">Call us anytime</span><span className="font-bold">{BRAND.phones[0]}</span></span>
                            </a>
                        </div>
                    </motion.div>
                </div>
            </section>

            {/* visas */}
            <section id="visas" className="scroll-mt-24 bg-neutral-50 px-6 py-24">
                <div className="mx-auto max-w-6xl">
                    <motion.div {...fadeUp} className="mx-auto max-w-2xl text-center">
                        <div className="flex justify-center"><Kicker>Our visa services</Kicker></div>
                        <h2 className="mt-4 text-3xl font-extrabold sm:text-4xl">We Have Many Types of Visa</h2>
                        <p className="mt-4 text-neutral-600">Whatever takes you abroad, our consultants know the paperwork, the rules and the pathways.</p>
                    </motion.div>
                    <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        {VISAS.map((v, i) => (
                            <motion.div key={v.title} {...fadeUp} transition={{ duration: 0.5, delay: i * 0.07 }} className="group rounded-2xl bg-white p-7 ring-1 ring-neutral-200/70 transition hover:bg-black hover:text-white hover:ring-black">
                                <span className="grid h-14 w-14 place-items-center rounded-xl bg-[#FF6316]/10 text-[#FF6316] transition group-hover:bg-[#FF6316] group-hover:text-white"><v.icon size={26} /></span>
                                <h3 className="mt-5 text-lg font-bold">{v.title}</h3>
                                <p className="mt-2 text-sm leading-relaxed text-neutral-600 group-hover:text-white/70">{v.text}</p>
                                <a href="#contact" className="mt-5 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-[#FF6316]">Enquire now <ArrowRight size={14} /></a>
                            </motion.div>
                        ))}
                        <motion.div {...fadeUp} className="flex flex-col justify-between rounded-2xl p-7 text-white" style={{ background: ORANGE }}>
                            <div>
                                <Sparkles size={28} />
                                <h3 className="mt-5 text-xl font-extrabold">Ready to start your application?</h3>
                                <p className="mt-2 text-sm text-white/85">Talk to an expert today and get a clear plan for your visa.</p>
                            </div>
                            <a href="#contact" className="mt-6 inline-flex w-fit items-center gap-2 rounded-full bg-black px-5 py-2.5 text-xs font-bold uppercase tracking-wide">Contact now <ArrowRight size={14} /></a>
                        </motion.div>
                    </div>
                </div>
            </section>

            {/* assessment band */}
            <section className="relative overflow-hidden bg-black px-6 py-16 text-white">
                <div className="pointer-events-none absolute -left-24 top-1/2 h-72 w-72 -translate-y-1/2 rounded-full opacity-40 blur-3xl" style={{ background: ORANGE }} />
                <div className="relative mx-auto flex max-w-6xl flex-col items-center justify-between gap-8 text-center md:flex-row md:text-left">
                    <div className="flex items-center gap-5">
                        <span className="hidden sm:grid h-16 w-16 shrink-0 place-items-center rounded-2xl" style={{ background: ORANGE }}><ShieldCheck size={30} /></span>
                        <div>
                            <h2 className="text-2xl font-extrabold sm:text-3xl">Get a Free Online Visa Assessment!</h2>
                            <p className="mt-2 text-white/70">Share your profile and our experts will tell you the best route, free of charge.</p>
                        </div>
                    </div>
                    <OrangeButton href="#contact" className="shrink-0">Apply for visa <ArrowRight size={16} /></OrangeButton>
                </div>
            </section>

            {/* why us */}
            <section className="px-6 py-24">
                <div className="mx-auto grid max-w-6xl gap-14 lg:grid-cols-[1fr_1.1fr]">
                    <motion.div {...fadeUp}>
                        <Kicker>Get your support</Kicker>
                        <h2 className="mt-4 text-3xl font-extrabold leading-tight sm:text-4xl">A Secure Company With Experience You Can Trust</h2>
                        <p className="mt-5 leading-relaxed text-neutral-600">
                            Our consultants keep up with immigration rules so you don't have to. We take on the paperwork and documentation, and find the pathway that gives you the best chance of success.
                        </p>
                        <div className="mt-8 grid grid-cols-2 gap-4">
                            {[
                                { n: '15', s: 'Destination countries' },
                                { n: '5', s: 'Visa categories' },
                                { n: '3', s: 'Coaching programmes' },
                                { n: '6', s: 'Days a week support' },
                            ].map(x => (
                                <div key={x.s} className="rounded-2xl border border-neutral-200 p-5">
                                    <div className="text-4xl font-extrabold">{x.n}<span style={{ color: ORANGE }}>+</span></div>
                                    <div className="mt-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">{x.s}</div>
                                </div>
                            ))}
                        </div>
                    </motion.div>
                    <div className="grid gap-5">
                        {[
                            { icon: BadgeCheck, title: 'Expert guidance', text: 'In-depth knowledge of immigration laws, policies and procedures for every country we serve.' },
                            { icon: ShieldCheck, title: 'Reduced stress', text: 'We manage the paperwork, documentation and deadlines, so your file is complete and on time.' },
                            { icon: Target, title: 'Maximised opportunities', text: 'We identify the immigration pathways and options that suit your profile and goals.' },
                            { icon: GraduationCap, title: 'Student portal', text: 'Upload documents, pay fees and follow every step of your case online, any time.' },
                        ].map((f, i) => (
                            <motion.div key={f.title} {...fadeUp} transition={{ duration: 0.5, delay: i * 0.08 }} className="flex gap-5 rounded-2xl bg-neutral-50 p-6 ring-1 ring-neutral-100">
                                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-white" style={{ background: i % 2 ? '#000' : ORANGE }}><f.icon size={22} /></span>
                                <div>
                                    <h3 className="font-bold">{f.title}</h3>
                                    <p className="mt-1 text-sm leading-relaxed text-neutral-600">{f.text}</p>
                                </div>
                            </motion.div>
                        ))}
                    </div>
                </div>
            </section>

            {/* countries */}
            <section id="countries" className="scroll-mt-24 bg-black px-6 py-24 text-white">
                <div className="mx-auto max-w-6xl">
                    <motion.div {...fadeUp} className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-end">
                        <div>
                            <Kicker light>Countries we deal in</Kicker>
                            <h2 className="mt-4 text-3xl font-extrabold sm:text-4xl">Your Next Destination Is Waiting</h2>
                        </div>
                        <p className="max-w-md text-white/60">Study, work or travel. We prepare applications for these countries every day.</p>
                    </motion.div>
                    <div className="mt-12 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                        {COUNTRIES.map(([flag, name], i) => (
                            <motion.a key={name} href="#contact" {...fadeUp} transition={{ duration: 0.4, delay: i * 0.03 }} className="group flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-4 transition hover:border-[#FF6316] hover:bg-[#FF6316]">
                                <span className="text-2xl">{flag}</span>
                                <span className="text-sm font-bold">{name}</span>
                                <ArrowRight size={14} className="ml-auto opacity-0 transition group-hover:opacity-100" />
                            </motion.a>
                        ))}
                    </div>
                </div>
            </section>

            {/* coaching */}
            <section id="coaching" className="scroll-mt-24 px-6 py-24">
                <div className="mx-auto max-w-6xl">
                    <motion.div {...fadeUp} className="mx-auto max-w-2xl text-center">
                        <div className="flex justify-center"><Kicker>Check our coaching</Kicker></div>
                        <h2 className="mt-4 text-3xl font-extrabold sm:text-4xl">Get the Best Coaching With GetVisa.World</h2>
                    </motion.div>
                    <div className="mt-14 grid gap-6 md:grid-cols-3">
                        {COACHING.map((c, i) => (
                            <motion.div key={c.title} {...fadeUp} transition={{ duration: 0.5, delay: i * 0.1 }} className="group relative overflow-hidden rounded-3xl border border-neutral-200 p-8 transition hover:border-transparent hover:shadow-[0_25px_60px_-25px_rgba(255,99,22,0.6)]">
                                <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-[#FF6316]/10 transition group-hover:scale-150" />
                                <span className="relative grid h-16 w-16 place-items-center rounded-2xl bg-black text-white transition group-hover:bg-[#FF6316]"><c.icon size={28} /></span>
                                <h3 className="relative mt-6 text-xl font-extrabold">{c.title}</h3>
                                <p className="relative mt-3 text-sm leading-relaxed text-neutral-600">{c.text}</p>
                                <a href="#contact" className="relative mt-6 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-[#FF6316]">Join a batch <ArrowRight size={14} /></a>
                            </motion.div>
                        ))}
                    </div>
                </div>
            </section>

            {/* process */}
            <section className="bg-neutral-50 px-6 py-24">
                <div className="mx-auto max-w-6xl">
                    <motion.div {...fadeUp} className="mx-auto max-w-2xl text-center">
                        <div className="flex justify-center"><Kicker>How it works</Kicker></div>
                        <h2 className="mt-4 text-3xl font-extrabold sm:text-4xl">From First Call to Take-off</h2>
                    </motion.div>
                    <div className="relative mt-14 grid gap-8 md:grid-cols-4">
                        <div className="absolute left-[12%] right-[12%] top-8 hidden h-[2px] border-t-2 border-dashed border-neutral-300 md:block" />
                        {STEPS.map((s, i) => (
                            <motion.div key={s.title} {...fadeUp} transition={{ duration: 0.5, delay: i * 0.1 }} className="relative text-center">
                                <div className="relative mx-auto grid h-16 w-16 place-items-center rounded-full bg-white text-[#FF6316] shadow-lg ring-4 ring-neutral-50">
                                    <s.icon size={26} />
                                    <span className="absolute -right-1 -top-1 grid h-6 w-6 place-items-center rounded-full bg-black text-[11px] font-bold text-white">{i + 1}</span>
                                </div>
                                <h3 className="mt-5 font-bold">{s.title}</h3>
                                <p className="mt-2 text-sm text-neutral-600">{s.text}</p>
                            </motion.div>
                        ))}
                    </div>
                </div>
            </section>

            {/* contact */}
            <ContactSection />

            {/* footer cta */}
            <section className="px-6">
                <div className="relative mx-auto -mb-20 max-w-6xl overflow-hidden rounded-3xl px-8 py-12 text-white sm:px-14" style={{ background: ORANGE }}>
                    <img src="/brands/getvisa/emblem.png" alt="" className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 opacity-20" />
                    <div className="relative flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
                        <div>
                            <h2 className="text-2xl font-extrabold sm:text-3xl">Need Visa & Immigration Consultation?</h2>
                            <p className="mt-2 text-white/85">Send a free request and our team will call you back.</p>
                        </div>
                        <a href="#contact" className="inline-flex items-center gap-2 rounded-full bg-black px-6 py-3 text-sm font-bold uppercase tracking-wide">Book appointment <CalendarClock size={16} /></a>
                    </div>
                </div>
            </section>

            {/* footer */}
            <footer className="bg-black px-6 pb-8 pt-36 text-white/70">
                <div className="mx-auto grid max-w-6xl gap-10 md:grid-cols-[1.4fr_1fr_1fr_1.3fr]">
                    <div>
                        <div className="flex items-center gap-3">
                            <img src="/brands/getvisa/emblem.png" alt="" className="h-14 w-14" />
                            <span className="text-xl font-extrabold tracking-wider text-white">GET<span style={{ color: ORANGE }}>VISA</span>.WORLD</span>
                        </div>
                        <p className="mt-5 text-sm leading-relaxed">Haryana based immigration consultants helping students, professionals and travellers reach their dream destinations since 2020.</p>
                        <div className="mt-5 flex gap-3">
                            <a href={BRAND.facebook} target="_blank" rel="noopener noreferrer" aria-label="Facebook" className="grid h-10 w-10 place-items-center rounded-full bg-white/10 transition hover:bg-[#FF6316] hover:text-white"><Facebook size={17} /></a>
                            <a href={BRAND.instagram} target="_blank" rel="noopener noreferrer" aria-label="Instagram" className="grid h-10 w-10 place-items-center rounded-full bg-white/10 transition hover:bg-[#FF6316] hover:text-white"><Instagram size={17} /></a>
                        </div>
                    </div>
                    <div>
                        <h4 className="text-sm font-bold uppercase tracking-wider text-white">Useful links</h4>
                        <ul className="mt-5 space-y-3 text-sm">
                            {NAV.map(n => <li key={n.href}><a href={n.href} className="hover:text-[#FF6316]">{n.label}</a></li>)}
                            <li><a href="/faq" onClick={e => { e.preventDefault(); navigate('/faq') }} className="hover:text-[#FF6316]">FAQs</a></li>
                        </ul>
                    </div>
                    <div>
                        <h4 className="text-sm font-bold uppercase tracking-wider text-white">Visas</h4>
                        <ul className="mt-5 space-y-3 text-sm">
                            {VISAS.map(v => <li key={v.title}><a href="#visas" className="hover:text-[#FF6316]">{v.title}</a></li>)}
                        </ul>
                    </div>
                    <div>
                        <h4 className="text-sm font-bold uppercase tracking-wider text-white">Get in touch</h4>
                        <ul className="mt-5 space-y-4 text-sm">
                            <li className="flex gap-3"><MapPin size={17} className="mt-0.5 shrink-0" style={{ color: ORANGE }} />{BRAND.address}</li>
                            <li className="flex gap-3"><Phone size={17} className="mt-0.5 shrink-0" style={{ color: ORANGE }} /><span className="flex flex-col">{BRAND.phones.map(p => <a key={p} href={tel(p)} className="hover:text-white">{p}</a>)}</span></li>
                            <li className="flex gap-3"><Mail size={17} className="mt-0.5 shrink-0" style={{ color: ORANGE }} /><a href={`mailto:${BRAND.email}`} className="hover:text-white">{BRAND.email}</a></li>
                            <li className="flex gap-3"><Clock size={17} className="mt-0.5 shrink-0" style={{ color: ORANGE }} /><span>{BRAND.hours}<br />Sunday closed</span></li>
                        </ul>
                    </div>
                </div>
                <div className="mx-auto mt-14 flex max-w-6xl flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs sm:flex-row">
                    <span>© {new Date().getFullYear()} GetVisa.World. All rights reserved.</span>
                    <span>Powered by <a href="https://techxsolutions.io/" target="_blank" rel="noopener noreferrer" className="font-semibold text-white hover:text-[#FF6316]">TechX Solutions</a></span>
                </div>
            </footer>
        </div>
    )
}

// Call-back form: goes into the agency's CRM as a contact enquiry.
const ContactSection = () => {
    const { commonPostPublicAPICall } = useApiCallUtils()
    const [sending, setSending] = useState(false)

    const submit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        const form = e.currentTarget
        const f = new FormData(form)
        const name = String(f.get('name') || '').trim()
        const email = String(f.get('email') || '').trim()
        const number = String(f.get('number') || '').trim()
        const service = String(f.get('service') || '').trim()
        const note = String(f.get('message') || '').trim()
        if (!name) return ErrorToast('Please enter your name')
        if (!number) return ErrorToast('Please enter your phone number')
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return ErrorToast('Please enter a valid email')
        const message = [service && `Interested in: ${service}`, note].filter(Boolean).join('\n') || 'Please call me back.'
        setSending(true)
        const { success } = await commonPostPublicAPICall({ name, email, number, message, agent_id: getAgentId() }, 'contact_us/add', true)
        setSending(false)
        if (success) {
            SuccessToast("Thank you! We'll call you back soon.")
            form.reset()
        }
    }

    const field = 'w-full rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3.5 text-sm outline-none transition placeholder:text-neutral-400 focus:border-[#FF6316] focus:bg-white focus:ring-4 focus:ring-[#FF6316]/10'

    return (
        <section id="contact" className="scroll-mt-24 px-6 py-24">
            <div className="mx-auto grid max-w-6xl overflow-hidden rounded-3xl shadow-[0_30px_80px_-30px_rgba(0,0,0,0.35)] ring-1 ring-neutral-100 lg:grid-cols-[1fr_1.3fr]">
                <div className="relative overflow-hidden bg-black p-10 text-white">
                    <div className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full opacity-40 blur-3xl" style={{ background: ORANGE }} />
                    <div className="relative">
                        <Kicker light>Contact us</Kicker>
                        <h2 className="mt-4 text-3xl font-extrabold">Get a Call Back</h2>
                        <p className="mt-3 text-white/70">Visit our office or send us your details. We reply within one working day.</p>
                        <ul className="mt-9 space-y-6">
                            <li className="flex gap-4"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl" style={{ background: ORANGE }}><MapPin size={19} /></span><span className="text-sm leading-relaxed"><b className="block text-white">Office</b><span className="text-white/70">{BRAND.address}</span></span></li>
                            <li className="flex gap-4"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10"><Phone size={19} /></span><span className="text-sm"><b className="block text-white">Phone</b>{BRAND.phones.map(p => <a key={p} href={tel(p)} className="block text-white/70 hover:text-white">{p}</a>)}</span></li>
                            <li className="flex gap-4"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10"><Mail size={19} /></span><span className="text-sm"><b className="block text-white">Email</b><a href={`mailto:${BRAND.email}`} className="text-white/70 hover:text-white">{BRAND.email}</a></span></li>
                            <li className="flex gap-4"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10"><Clock size={19} /></span><span className="text-sm"><b className="block text-white">Opening hours</b><span className="text-white/70">{BRAND.hours} · Sunday closed</span></span></li>
                        </ul>
                    </div>
                </div>
                <form onSubmit={submit} className="grid gap-4 bg-white p-8 sm:grid-cols-2 sm:p-10">
                    <h3 className="text-xl font-extrabold sm:col-span-2">Send us a message</h3>
                    <input name="name" placeholder="Your name *" className={field} autoComplete="name" />
                    <input name="number" placeholder="Phone number *" className={field} autoComplete="tel" {...phoneInputProps} onInput={sanitizePhoneInput as any} />
                    <input name="email" type="email" placeholder="Email address *" className={`${field} sm:col-span-2`} autoComplete="email" />
                    <select name="service" defaultValue="" className={`${field} sm:col-span-2`}>
                        <option value="">What are you interested in?</option>
                        {VISAS.map(v => <option key={v.title}>{v.title}</option>)}
                        {COACHING.map(c => <option key={c.title}>{c.title}</option>)}
                    </select>
                    <textarea name="message" rows={4} placeholder="Tell us about your plans (country, course, timeline)" className={`${field} sm:col-span-2 resize-none`} />
                    <div className="flex flex-wrap items-center justify-between gap-4 sm:col-span-2">
                        <span className="text-xs text-neutral-500">Your details are only used to contact you about your enquiry.</span>
                        <button type="submit" disabled={sending} className="inline-flex items-center gap-2 rounded-full px-7 py-3.5 text-sm font-bold uppercase tracking-wide text-white transition hover:brightness-110 disabled:opacity-60" style={{ background: ORANGE }}>
                            {sending ? 'Sending…' : <>Send message <Send size={16} /></>}
                        </button>
                    </div>
                </form>
            </div>
        </section>
    )
}

export default GetVisaLanding
