import { useEffect } from 'react'
import { motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Briefcase, GraduationCap, Mail, MapPin, Phone } from 'lucide-react'

// GetVisa.World home page: brand screen with the two ways in (team login, student login).
const ORANGE = '#FF6316'

const BRAND = {
    phone: '+91-99961-00966',
    email: 'getvisa.ynr@gmail.com',
    address: 'SCO 143, Sector-17, Yamuna Nagar (HR)',
}

const GetVisaLanding = () => {
    const navigate = useNavigate()

    useEffect(() => {
        const id = 'gv-font'
        if (!document.getElementById(id)) {
            const link = document.createElement('link')
            link.id = id
            link.rel = 'stylesheet'
            link.href = 'https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800&display=swap'
            document.head.appendChild(link)
        }
        document.title = 'GetVisa.World | Login'
    }, [])

    const options = [
        {
            icon: Briefcase,
            title: 'Team login',
            text: 'For GetVisa.World staff and counsellors. Manage leads, students and applications.',
            cta: 'Login to CRM',
            onClick: () => window.location.assign('/agency/login'),
            light: true,
        },
        {
            icon: GraduationCap,
            title: 'Student login',
            text: 'Track your visa application, upload documents and pay fees online.',
            cta: 'Student login',
            onClick: () => navigate('/login'),
            light: false,
        },
    ]

    return (
        <div className="gv-landing relative flex min-h-screen flex-col overflow-hidden bg-black text-white antialiased">
            <style>{`.gv-landing, .gv-landing h1, .gv-landing h2, .gv-landing h3, .gv-landing button { font-family: 'Montserrat', ui-sans-serif, system-ui, sans-serif; }`}</style>
            <div className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ backgroundImage: 'radial-gradient(#fff 1px, transparent 1px)', backgroundSize: '22px 22px' }} />
            <div className="pointer-events-none absolute -right-48 -top-48 h-[560px] w-[560px] rounded-full opacity-30 blur-3xl" style={{ background: ORANGE }} />
            <div className="pointer-events-none absolute -bottom-56 -left-40 h-[460px] w-[460px] rounded-full opacity-20 blur-3xl" style={{ background: ORANGE }} />

            <main className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center gap-12 px-6 py-14 lg:flex-row lg:gap-16">
                <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="flex flex-col items-center text-center lg:w-[44%] lg:items-start lg:text-left">
                    <motion.img
                        src="/brands/getvisa/emblem.png"
                        alt="GetVisa.World"
                        className="h-40 w-40 drop-shadow-[0_25px_50px_rgba(255,99,22,0.35)] sm:h-52 sm:w-52"
                        animate={{ y: [0, -8, 0] }}
                        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
                    />
                    <div className="mt-8 text-3xl font-extrabold tracking-[0.12em] sm:text-4xl">
                        GET<span style={{ color: ORANGE }}>VISA</span>.WORLD
                    </div>
                    <h1 className="mt-4 text-lg font-semibold text-white/80 sm:text-xl">
                        Your gateway to <span style={{ color: ORANGE }}>global education</span> excellence
                    </h1>
                    <p className="mt-3 max-w-md text-sm leading-relaxed text-white/55">Choose how you want to sign in.</p>
                </motion.div>

                <div className="grid w-full max-w-md gap-5 sm:max-w-2xl sm:grid-cols-2 lg:w-[56%] lg:max-w-none">
                    {options.map((o, i) => (
                        <motion.button
                            key={o.title}
                            type="button"
                            onClick={o.onClick}
                            initial={{ opacity: 0, y: 24 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.5, delay: 0.15 + i * 0.1 }}
                            className={`group relative flex flex-col items-start overflow-hidden rounded-3xl p-8 text-left transition hover:-translate-y-1 ${o.light ? 'bg-white text-neutral-900' : 'text-white'}`}
                            style={o.light ? undefined : { background: ORANGE }}
                        >
                            <span className={`grid h-14 w-14 place-items-center rounded-2xl text-white transition group-hover:rotate-6 ${o.light ? '' : 'bg-black'}`} style={o.light ? { background: ORANGE } : undefined}>
                                <o.icon size={26} />
                            </span>
                            <h2 className="mt-6 text-2xl font-extrabold">{o.title}</h2>
                            <p className={`mt-2 flex-1 text-sm leading-relaxed ${o.light ? 'text-neutral-600' : 'text-white/85'}`}>{o.text}</p>
                            <span className={`mt-8 inline-flex items-center gap-2 rounded-full px-5 py-3 text-xs font-bold uppercase tracking-wide ${o.light ? 'bg-black text-white' : 'bg-white text-neutral-900'}`}>
                                {o.cta} <ArrowRight size={15} className="transition group-hover:translate-x-1" />
                            </span>
                        </motion.button>
                    ))}
                </div>
            </main>

            <footer className="relative border-t border-white/10 px-6 py-5 text-xs text-white/55">
                <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 md:flex-row">
                    <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
                        <a href={`tel:${BRAND.phone.replace(/[^+\d]/g, '')}`} className="flex items-center gap-2 hover:text-white"><Phone size={13} style={{ color: ORANGE }} />{BRAND.phone}</a>
                        <a href={`mailto:${BRAND.email}`} className="flex items-center gap-2 hover:text-white"><Mail size={13} style={{ color: ORANGE }} />{BRAND.email}</a>
                        <span className="flex items-center gap-2"><MapPin size={13} style={{ color: ORANGE }} />{BRAND.address}</span>
                    </div>
                    <span>© {new Date().getFullYear()} GetVisa.World · Powered by <a href="https://techxsolutions.io/" target="_blank" rel="noopener noreferrer" className="font-semibold text-white hover:text-[#FF6316]">TechX Solutions</a></span>
                </div>
            </footer>
        </div>
    )
}

export default GetVisaLanding
