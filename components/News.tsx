import React, { useState, useMemo, useEffect } from 'react';
import { newsData, NewsItem, NewsCategory } from '../data/news';
import { RIPCEL_COUNTRIES } from '../data/questionnaireEje3';
import { useLanguage } from '../i18n';
import { db } from '../firebase';
import {
    collection,
    getDocs,
    addDoc,
    updateDoc,
    deleteDoc,
    doc,
    serverTimestamp
} from 'firebase/firestore';

interface NewsProps {
    userProfile?: {
        uid: string;
        name: string;
        email: string;
        role: string;
        approved: boolean;
        canManageNews?: boolean;
        institution?: string;
        position?: string;
        country?: string;
    } | null;
}

const NEWS_CATEGORIES: NewsCategory[] = ['Noticia', 'Evento', 'Publicación', 'Logro'];

const PUBLICATION_TYPES = [
    'Artículo científico',
    'Libro',
    'Capítulo de libro',
    'Ponencia / Memoria de congreso',
    'Informe técnico / Documento de trabajo',
    'Tesis de grado / posgrado'
];

const emptyForm = () => ({
    category: 'Noticia' as NewsCategory,
    date: new Date().toISOString().split('T')[0],
    title: '',
    summary: '',
    description: '',
    highlight: '',
    publicationType: 'Artículo científico',
    doiIsbn: '',
    authors: '',
    year: String(new Date().getFullYear()),
    endDate: '',
    location: '',
    source: 'Red RIPCEL - Eje 4',
    country: '',
    link: '',
    publishedInCyted: false
});

export const News: React.FC<NewsProps> = ({ userProfile }) => {
    const { language, t } = useLanguage();
    const [filterCountry, setFilterCountry] = useState('__all__');
    const [filterCategory, setFilterCategory] = useState<'__all__' | NewsCategory>('__all__');
    const [cloudNews, setCloudNews] = useState<NewsItem[]>([]);
    const [loadingCloud, setLoadingCloud] = useState(true);
    const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

    // Editor state
    const [showForm, setShowForm] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [form, setForm] = useState(emptyForm());
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState<string | null>(null);

    // CYTED copy helper modal
    const [cytedModalItem, setCytedModalItem] = useState<NewsItem | null>(null);

    const canManage = Boolean(
        userProfile &&
        (userProfile.role === 'admin' || (userProfile.approved && userProfile.canManageNews))
    );

    const showToast = (msg: string) => {
        setToast(msg);
        setTimeout(() => setToast(null), 3500);
    };

    const fetchCloudNews = async () => {
        setLoadingCloud(true);
        try {
            const snap = await getDocs(collection(db, 'news'));
            const items: NewsItem[] = snap.docs.map(d => {
                const raw = d.data();
                return {
                    id: d.id,
                    title: raw.title || '',
                    summary: raw.summary || '',
                    description: raw.description || '',
                    date: raw.date || new Date().toISOString().split('T')[0],
                    source: raw.source || 'Red RIPCEL',
                    country: raw.country || undefined,
                    link: raw.link || '#',
                    category: (raw.category as NewsCategory) || 'Noticia',
                    highlight: raw.highlight || '',
                    publicationType: raw.publicationType || '',
                    doiIsbn: raw.doiIsbn || '',
                    authors: raw.authors || '',
                    year: raw.year || (raw.date ? String(raw.date).slice(0, 4) : ''),
                    endDate: raw.endDate || '',
                    location: raw.location || '',
                    publishedInCyted: Boolean(raw.publishedInCyted),
                    isFromCloud: true,
                    authorName: raw.authorName || '',
                    createdByUid: raw.createdByUid || ''
                };
            });
            setCloudNews(items);
        } catch (err) {
            console.warn('No se pudieron cargar noticias desde Firestore:', err);
        } finally {
            setLoadingCloud(false);
        }
    };

    useEffect(() => {
        fetchCloudNews();
    }, []);

    const allNews = useMemo(() => {
        const merged = [...cloudNews, ...newsData];
        return merged.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    }, [cloudNews]);

    const countries = useMemo(() => {
        const set = new Set(allNews.filter(n => n.country).map(n => n.country!));
        return Array.from(set).sort();
    }, [allNews]);

    const filtered = useMemo(() => {
        return allNews.filter(n => {
            const matchCountry = filterCountry === '__all__' || n.country === filterCountry;
            const matchCat = filterCategory === '__all__' || (n.category || 'Noticia') === filterCategory;
            return matchCountry && matchCat;
        });
    }, [filterCountry, filterCategory, allNews]);

    const formatDate = (dateStr: string) => {
        if (!dateStr) return '';
        const d = new Date(dateStr + 'T00:00:00');
        const locale = language === 'en' ? 'en-US' : 'es-ES';
        return d.toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' });
    };

    const handleOpenNew = () => {
        setEditingId(null);
        setForm(emptyForm());
        setShowForm(true);
    };

    const handleOpenEdit = (item: NewsItem) => {
        setEditingId(item.id);
        setForm({
            category: item.category || 'Noticia',
            date: item.date,
            title: item.title,
            summary: item.summary,
            description: item.description || '',
            highlight: item.highlight || '',
            publicationType: item.publicationType || 'Artículo científico',
            doiIsbn: item.doiIsbn || '',
            authors: item.authors || '',
            year: item.year || (item.date ? item.date.slice(0, 4) : String(new Date().getFullYear())),
            endDate: item.endDate || '',
            location: item.location || '',
            source: item.source,
            country: item.country || '',
            link: item.link === '#' ? '' : item.link,
            publishedInCyted: Boolean(item.publishedInCyted)
        });
        setShowForm(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.title.trim() || !form.summary.trim()) {
            showToast('Por favor completa al menos el título y el resumen de la noticia.');
            return;
        }
        setSaving(true);
        try {
            const payload = {
                category: form.category,
                title: form.title.trim(),
                summary: form.summary.trim(),
                description: form.description.trim(),
                highlight: form.highlight.trim(),
                publicationType: form.category === 'Publicación' ? form.publicationType : '',
                doiIsbn: form.category === 'Publicación' ? form.doiIsbn.trim() : '',
                authors: form.category === 'Publicación' ? form.authors.trim() : '',
                year: form.category === 'Publicación' ? (form.year.trim() || form.date.slice(0, 4)) : '',
                endDate: form.category === 'Evento' ? (form.endDate || form.date) : '',
                location: form.category === 'Evento' ? form.location.trim() : '',
                date: form.date || new Date().toISOString().split('T')[0],
                source: form.source.trim() || 'Red RIPCEL',
                country: form.country || '',
                link: form.link.trim() || '#',
                publishedInCyted: form.publishedInCyted,
                authorName: userProfile?.name || 'Editor RIPCEL',
                updatedAt: serverTimestamp()
            };

            if (editingId) {
                await updateDoc(doc(db, 'news', editingId), payload);
                showToast('Noticia actualizada correctamente en Firestore.');
            } else {
                await addDoc(collection(db, 'news'), {
                    ...payload,
                    createdByUid: userProfile?.uid || '',
                    createdAt: serverTimestamp()
                });
                showToast('¡Noticia publicada con éxito en ripcel.com!');
            }

            setShowForm(false);
            setEditingId(null);
            setForm(emptyForm());
            await fetchCloudNews();
        } catch (err: any) {
            console.error('Error guardando noticia:', err);
            showToast(`⚠️ Error al guardar: ${err.message || 'Verifica permisos'}`);
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (item: NewsItem) => {
        if (!window.confirm(`¿Eliminar permanentemente la noticia "${item.title}"?`)) return;
        try {
            await deleteDoc(doc(db, 'news', item.id));
            showToast('Noticia eliminada de Firestore.');
            await fetchCloudNews();
        } catch (err: any) {
            console.error('Error eliminando noticia:', err);
            showToast(`⚠️ Error al eliminar: ${err.message || 'Verifica permisos'}`);
        }
    };

    const handleToggleCytedStatus = async (item: NewsItem) => {
        if (!item.isFromCloud) return;
        const nextVal = !Boolean(item.publishedInCyted);
        try {
            await updateDoc(doc(db, 'news', item.id), {
                publishedInCyted: nextVal,
                updatedAt: serverTimestamp()
            });
            setCloudNews(prev => prev.map(n => n.id === item.id ? { ...n, publishedInCyted: nextVal } : n));
            if (cytedModalItem?.id === item.id) {
                setCytedModalItem({ ...cytedModalItem, publishedInCyted: nextVal });
            }
            showToast(nextVal ? 'Marcada como publicada en el portal CYTED.' : 'Desmarcada de publicado en CYTED.');
        } catch (err: any) {
            showToast(`⚠️ Error actualizando estado CYTED: ${err.message || 'Error'}`);
        }
    };

    const copyToClipboard = async (text: string, label: string) => {
        try {
            await navigator.clipboard.writeText(text);
            showToast(`📋 ${label} copiado al portapapeles`);
        } catch {
            showToast('No se pudo copiar automáticamente; selecciona y copia manualmente.');
        }
    };

    const buildCytedDescription = (item: NewsItem) => {
        const parts: string[] = [];
        if (item.description && item.description.trim()) {
            parts.push(item.description.trim());
        } else {
            parts.push(item.summary.trim());
        }
        if (item.source) {
            parts.push(`\nFuente: ${item.source}${item.country ? ` (${item.country})` : ''}`);
        }
        if (item.link && item.link !== '#') {
            parts.push(`Más información: ${item.link}`);
        } else {
            parts.push(`Más información en el Observatorio RIPCEL: https://www.ripcel.com`);
        }
        return parts.join('\n');
    };

    return (
        <div className="bg-stone-50 min-h-screen py-10">
            {toast && (
                <div className="fixed bottom-5 right-5 z-50 bg-stone-900 text-white text-xs px-4 py-3 rounded-xl shadow-xl flex items-center gap-2 font-mono">
                    <span className="w-2 h-2 rounded-full bg-teal-400 animate-pulse"></span>
                    {toast}
                </div>
            )}

            {/* CYTED Mirror Helper Modal */}
            {cytedModalItem && (
                <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl border border-stone-200 shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
                        <div className="flex items-start justify-between gap-3 border-b border-stone-200 pb-3">
                            <div>
                                <span className="text-[10px] font-mono uppercase tracking-widest text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                    Asistente de Espejo · Portal CYTED (726RT0203)
                                </span>
                                <h3 className="text-lg font-bold text-stone-900 mt-1">
                                    Copiar campos listos para {cytedModalItem.category || 'Noticia'} en CYTED
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setCytedModalItem(null)}
                                className="text-stone-400 hover:text-stone-700 font-bold text-lg px-2"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="text-xs text-stone-600 bg-stone-50 border border-stone-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                            <span>Usa cada botón para pegar directo en el formulario <strong>Nuevo registro</strong> de CYTED:</span>
                            <a
                                href="https://www.cyted.org/web_redes.php?id_rede=599"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-bold text-teal-700 hover:text-teal-900 underline"
                            >
                                Abrir Panel CYTED ↗
                            </a>
                        </div>

                        <div className="space-y-3 text-xs">
                            {cytedModalItem.category === 'Publicación' ? (
                                <>
                                    {/* Tipo de publicación */}
                                    <div className="p-3 rounded-xl border border-stone-200 bg-white flex items-center justify-between gap-3">
                                        <div>
                                            <div className="text-[10px] font-mono uppercase text-stone-400 font-bold">Tipo de publicación · Área temática</div>
                                            <div className="font-bold text-stone-800 mt-0.5">
                                                {cytedModalItem.publicationType || 'Artículo científico'} · Área 7 – Energía
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => copyToClipboard(cytedModalItem.publicationType || 'Artículo científico', 'Tipo de publicación')}
                                            className="px-3 py-1.5 bg-stone-100 hover:bg-teal-50 text-stone-700 hover:text-teal-800 font-bold rounded-lg border border-stone-200"
                                        >
                                            📋 Copiar
                                        </button>
                                    </div>

                                    {/* Título */}
                                    <div className="p-3 rounded-xl border border-stone-200 bg-white flex items-start justify-between gap-3">
                                        <div className="flex-1">
                                            <div className="text-[10px] font-mono uppercase text-stone-400 font-bold">Título</div>
                                            <div className="font-bold text-stone-800 mt-0.5">{cytedModalItem.title}</div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => copyToClipboard(cytedModalItem.title, 'Título')}
                                            className="px-3 py-1.5 bg-stone-100 hover:bg-teal-50 text-stone-700 hover:text-teal-800 font-bold rounded-lg border border-stone-200 flex-shrink-0"
                                        >
                                            📋 Copiar
                                        </button>
                                    </div>

                                    {/* Prólogo */}
                                    <div className="p-3 rounded-xl border border-stone-200 bg-white flex items-start justify-between gap-3">
                                        <div className="flex-1">
                                            <div className="text-[10px] font-mono uppercase text-stone-400 font-bold">Prólogo (Abstract / Resumen para TinyMCE)</div>
                                            <div className="text-stone-700 mt-0.5 leading-relaxed whitespace-pre-line max-h-40 overflow-y-auto">
                                                {cytedModalItem.description?.trim() || cytedModalItem.summary}
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => copyToClipboard(cytedModalItem.description?.trim() || cytedModalItem.summary, 'Prólogo')}
                                            className="px-3 py-1.5 bg-stone-100 hover:bg-teal-50 text-stone-700 hover:text-teal-800 font-bold rounded-lg border border-stone-200 flex-shrink-0"
                                        >
                                            📋 Copiar
                                        </button>
                                    </div>

                                    {/* ISBN/ISSN/DOI */}
                                    <div className="p-3 rounded-xl border border-stone-200 bg-white flex items-center justify-between gap-3">
                                        <div>
                                            <div className="text-[10px] font-mono uppercase text-stone-400 font-bold">ISBN / ISSN / DOI</div>
                                            <div className="font-mono font-bold text-stone-800 mt-0.5">{cytedModalItem.doiIsbn || '—'}</div>
                                        </div>
                                        {cytedModalItem.doiIsbn && (
                                            <button
                                                type="button"
                                                onClick={() => copyToClipboard(cytedModalItem.doiIsbn || '', 'ISBN/ISSN/DOI')}
                                                className="px-3 py-1.5 bg-stone-100 hover:bg-teal-50 text-stone-700 hover:text-teal-800 font-bold rounded-lg border border-stone-200"
                                            >
                                                📋 Copiar
                                            </button>
                                        )}
                                    </div>

                                    {/* Enlace */}
                                    <div className="p-3 rounded-xl border border-stone-200 bg-white flex items-center justify-between gap-3">
                                        <div className="min-w-0 flex-1">
                                            <div className="text-[10px] font-mono uppercase text-stone-400 font-bold">Enlace</div>
                                            <div className="font-mono text-teal-700 mt-0.5 truncate">{cytedModalItem.link && cytedModalItem.link !== '#' ? cytedModalItem.link : 'https://www.ripcel.com'}</div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => copyToClipboard(cytedModalItem.link && cytedModalItem.link !== '#' ? cytedModalItem.link : 'https://www.ripcel.com', 'Enlace')}
                                            className="px-3 py-1.5 bg-stone-100 hover:bg-teal-50 text-stone-700 hover:text-teal-800 font-bold rounded-lg border border-stone-200 flex-shrink-0"
                                        >
                                            📋 Copiar
                                        </button>
                                    </div>

                                    {/* Año & País */}
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="p-3 rounded-xl border border-stone-200 bg-white flex items-center justify-between gap-2">
                                            <div>
                                                <div className="text-[10px] font-mono uppercase text-stone-400 font-bold">Año</div>
                                                <div className="font-mono font-bold text-stone-800 mt-0.5">{cytedModalItem.year || cytedModalItem.date.slice(0, 4)}</div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => copyToClipboard(cytedModalItem.year || cytedModalItem.date.slice(0, 4), 'Año')}
                                                className="px-2.5 py-1 bg-stone-100 hover:bg-teal-50 text-stone-700 font-bold rounded-lg border border-stone-200"
                                            >
                                                📋
                                            </button>
                                        </div>
                                        <div className="p-3 rounded-xl border border-stone-200 bg-white flex items-center justify-between gap-2">
                                            <div>
                                                <div className="text-[10px] font-mono uppercase text-stone-400 font-bold">País</div>
                                                <div className="font-bold text-stone-800 mt-0.5">{cytedModalItem.country || 'Iberoamérica'}</div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Autores */}
                                    <div className="p-3 rounded-xl border border-stone-200 bg-white flex items-start justify-between gap-3">
                                        <div className="flex-1">
                                            <div className="text-[10px] font-mono uppercase text-stone-400 font-bold">Autores</div>
                                            <div className="text-stone-800 mt-0.5">{cytedModalItem.authors || '—'}</div>
                                        </div>
                                        {cytedModalItem.authors && (
                                            <button
                                                type="button"
                                                onClick={() => copyToClipboard(cytedModalItem.authors || '', 'Autores')}
                                                className="px-3 py-1.5 bg-stone-100 hover:bg-teal-50 text-stone-700 hover:text-teal-800 font-bold rounded-lg border border-stone-200 flex-shrink-0"
                                            >
                                                📋 Copiar
                                            </button>
                                        )}
                                    </div>
                                </>
                            ) : cytedModalItem.category === 'Evento' ? (
                                <>
                                    {/* Título */}
                                    <div className="p-3 rounded-xl border border-stone-200 bg-white flex items-start justify-between gap-3">
                                        <div className="flex-1">
                                            <div className="text-[10px] font-mono uppercase text-stone-400 font-bold">Título</div>
                                            <div className="font-bold text-stone-800 mt-0.5">{cytedModalItem.title}</div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => copyToClipboard(cytedModalItem.title, 'Título')}
                                            className="px-3 py-1.5 bg-stone-100 hover:bg-teal-50 text-stone-700 hover:text-teal-800 font-bold rounded-lg border border-stone-200 flex-shrink-0"
                                        >
                                            📋 Copiar
                                        </button>
                                    </div>

                                    {/* Descripción */}
                                    <div className="p-3 rounded-xl border border-stone-200 bg-white flex items-start justify-between gap-3">
                                        <div className="flex-1">
                                            <div className="text-[10px] font-mono uppercase text-stone-400 font-bold">Descripción (para editor TinyMCE)</div>
                                            <div className="text-stone-700 mt-0.5 leading-relaxed whitespace-pre-line max-h-40 overflow-y-auto">
                                                {buildCytedDescription(cytedModalItem)}
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => copyToClipboard(buildCytedDescription(cytedModalItem), 'Descripción')}
                                            className="px-3 py-1.5 bg-stone-100 hover:bg-teal-50 text-stone-700 hover:text-teal-800 font-bold rounded-lg border border-stone-200 flex-shrink-0"
                                        >
                                            📋 Copiar
                                        </button>
                                    </div>

                                    {/* Inicio & Fin */}
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="p-3 rounded-xl border border-stone-200 bg-white flex items-center justify-between gap-2">
                                            <div>
                                                <div className="text-[10px] font-mono uppercase text-stone-400 font-bold">Inicio</div>
                                                <div className="font-mono font-bold text-stone-800 mt-0.5">{cytedModalItem.date}</div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => copyToClipboard(cytedModalItem.date, 'Fecha de Inicio')}
                                                className="px-2.5 py-1 bg-stone-100 hover:bg-teal-50 text-stone-700 font-bold rounded-lg border border-stone-200"
                                            >
                                                📋
                                            </button>
                                        </div>
                                        <div className="p-3 rounded-xl border border-stone-200 bg-white flex items-center justify-between gap-2">
                                            <div>
                                                <div className="text-[10px] font-mono uppercase text-stone-400 font-bold">Fin</div>
                                                <div className="font-mono font-bold text-stone-800 mt-0.5">{cytedModalItem.endDate || cytedModalItem.date}</div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => copyToClipboard(cytedModalItem.endDate || cytedModalItem.date, 'Fecha de Fin')}
                                                className="px-2.5 py-1 bg-stone-100 hover:bg-teal-50 text-stone-700 font-bold rounded-lg border border-stone-200"
                                            >
                                                📋
                                            </button>
                                        </div>
                                    </div>

                                    {/* Localidad */}
                                    <div className="p-3 rounded-xl border border-stone-200 bg-white flex items-center justify-between gap-3">
                                        <div className="flex-1">
                                            <div className="text-[10px] font-mono uppercase text-stone-400 font-bold">Localidad</div>
                                            <div className="font-bold text-stone-800 mt-0.5">{cytedModalItem.location || cytedModalItem.country || 'Virtual / Iberoamérica'}</div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => copyToClipboard(cytedModalItem.location || cytedModalItem.country || 'Virtual / Iberoamérica', 'Localidad')}
                                            className="px-3 py-1.5 bg-stone-100 hover:bg-teal-50 text-stone-700 hover:text-teal-800 font-bold rounded-lg border border-stone-200 flex-shrink-0"
                                        >
                                            📋 Copiar
                                        </button>
                                    </div>
                                </>
                            ) : (
                                <>
                                    {/* Fecha */}
                                    <div className="p-3 rounded-xl border border-stone-200 bg-white flex items-center justify-between gap-3">
                                        <div>
                                            <div className="text-[10px] font-mono uppercase text-stone-400 font-bold">Fecha</div>
                                            <div className="font-mono font-bold text-stone-800 mt-0.5">{cytedModalItem.date}</div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => copyToClipboard(cytedModalItem.date, 'Fecha')}
                                            className="px-3 py-1.5 bg-stone-100 hover:bg-teal-50 text-stone-700 hover:text-teal-800 font-bold rounded-lg border border-stone-200"
                                        >
                                            📋 Copiar
                                        </button>
                                    </div>

                                    {/* Título */}
                                    <div className="p-3 rounded-xl border border-stone-200 bg-white flex items-start justify-between gap-3">
                                        <div className="flex-1">
                                            <div className="text-[10px] font-mono uppercase text-stone-400 font-bold">Título</div>
                                            <div className="font-bold text-stone-800 mt-0.5">{cytedModalItem.title}</div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => copyToClipboard(cytedModalItem.title, 'Título')}
                                            className="px-3 py-1.5 bg-stone-100 hover:bg-teal-50 text-stone-700 hover:text-teal-800 font-bold rounded-lg border border-stone-200 flex-shrink-0"
                                        >
                                            📋 Copiar
                                        </button>
                                    </div>

                                    {/* Resumen */}
                                    <div className="p-3 rounded-xl border border-stone-200 bg-white flex items-start justify-between gap-3">
                                        <div className="flex-1">
                                            <div className="text-[10px] font-mono uppercase text-stone-400 font-bold">Resumen</div>
                                            <div className="text-stone-700 mt-0.5 leading-relaxed">{cytedModalItem.summary}</div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => copyToClipboard(cytedModalItem.summary, 'Resumen')}
                                            className="px-3 py-1.5 bg-stone-100 hover:bg-teal-50 text-stone-700 hover:text-teal-800 font-bold rounded-lg border border-stone-200 flex-shrink-0"
                                        >
                                            📋 Copiar
                                        </button>
                                    </div>

                                    {/* Descripción */}
                                    <div className="p-3 rounded-xl border border-stone-200 bg-white flex items-start justify-between gap-3">
                                        <div className="flex-1">
                                            <div className="text-[10px] font-mono uppercase text-stone-400 font-bold">Descripción (para editor TinyMCE)</div>
                                            <div className="text-stone-700 mt-0.5 leading-relaxed whitespace-pre-line max-h-40 overflow-y-auto">
                                                {buildCytedDescription(cytedModalItem)}
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => copyToClipboard(buildCytedDescription(cytedModalItem), 'Descripción')}
                                            className="px-3 py-1.5 bg-stone-100 hover:bg-teal-50 text-stone-700 hover:text-teal-800 font-bold rounded-lg border border-stone-200 flex-shrink-0"
                                        >
                                            📋 Copiar
                                        </button>
                                    </div>

                                    {/* Destaque */}
                                    {cytedModalItem.highlight && (
                                        <div className="p-3 rounded-xl border border-stone-200 bg-white flex items-center justify-between gap-3">
                                            <div>
                                                <div className="text-[10px] font-mono uppercase text-stone-400 font-bold">Destaque</div>
                                                <div className="font-semibold text-stone-800 mt-0.5">{cytedModalItem.highlight}</div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => copyToClipboard(cytedModalItem.highlight || '', 'Destaque')}
                                                className="px-3 py-1.5 bg-stone-100 hover:bg-teal-50 text-stone-700 hover:text-teal-800 font-bold rounded-lg border border-stone-200"
                                            >
                                                📋 Copiar
                                            </button>
                                        </div>
                                    )}
                                </>
                            )}
                        </div>

                        <div className="pt-3 border-t border-stone-200 flex flex-wrap items-center justify-between gap-3">
                            {cytedModalItem.isFromCloud && (
                                <button
                                    type="button"
                                    onClick={() => handleToggleCytedStatus(cytedModalItem)}
                                    className={`px-4 py-2 text-xs font-bold rounded-xl transition-colors ${
                                        cytedModalItem.publishedInCyted
                                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                            : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                                    }`}
                                >
                                    {cytedModalItem.publishedInCyted
                                        ? '✓ Ya marcada como Publicada en CYTED'
                                        : '✓ Marcar como Publicada en CYTED'}
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => setCytedModalItem(null)}
                                className="px-4 py-2 text-xs font-semibold bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl"
                            >
                                Cerrar
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-6xl">
                {/* Header */}
                <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-black text-stone-900 tracking-tight">{t('news.title')}</h1>
                        <p className="text-stone-500 text-sm mt-1 max-w-2xl">
                            {t('news.subtitle')}
                        </p>
                    </div>

                    {canManage && (
                        <div className="flex items-center gap-3">
                            <span className="text-[10px] font-mono uppercase tracking-wider px-2.5 py-1 rounded-full bg-teal-50 text-teal-800 border border-teal-200 font-bold">
                                {userProfile?.role === 'admin' ? 'Admin' : 'Editor Eje 4'}
                            </span>
                            <button
                                type="button"
                                onClick={showForm ? () => setShowForm(false) : handleOpenNew}
                                className="px-4 py-2.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold rounded-xl shadow-sm transition-all flex items-center gap-1.5"
                            >
                                {showForm ? '✕ Cancelar' : '＋ Publicar Noticia'}
                            </button>
                        </div>
                    )}
                </div>

                {/* Create / Edit News Form (1:1 Compatible with CYTED fields) */}
                {canManage && showForm && (
                    <form
                        onSubmit={handleSubmit}
                        className="bg-white border border-teal-200 rounded-2xl p-6 shadow-editorial mb-8 space-y-4"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3">
                            <div>
                                <span className="text-[10px] font-mono uppercase tracking-widest text-teal-700 font-bold bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                                    Gestión de Noticias · Eje 4 (Compatible con Portal CYTED)
                                </span>
                                <h2 className="text-lg font-bold text-stone-900 mt-1">
                                    {editingId ? 'Editar Registro' : 'Nuevo Registro para RIPCEL y CYTED'}
                                </h2>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div>
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1">
                                    Sección CYTED *
                                </label>
                                <select
                                    value={form.category}
                                    onChange={e => setForm({ ...form, category: e.target.value as NewsCategory })}
                                    className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                                >
                                    {NEWS_CATEGORIES.map(cat => (
                                        <option key={cat} value={cat}>{cat}</option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1">
                                    Fecha *
                                </label>
                                <input
                                    type="date"
                                    required
                                    value={form.date}
                                    onChange={e => setForm({ ...form, date: e.target.value })}
                                    className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>

                            <div>
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1">
                                    Destaque (Opcional CYTED)
                                </label>
                                <input
                                    type="text"
                                    placeholder="Ej. Taller UNAM 2026, Destacada..."
                                    value={form.highlight}
                                    onChange={e => setForm({ ...form, highlight: e.target.value })}
                                    className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>

                            <div className="md:col-span-3">
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1">
                                    Título *
                                </label>
                                <input
                                    type="text"
                                    required
                                    placeholder="Ej. RIPCEL celebra con éxito su 1er Taller Internacional en la UNAM..."
                                    value={form.title}
                                    onChange={e => setForm({ ...form, title: e.target.value })}
                                    className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>

                            <div className="md:col-span-3">
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1">
                                    Resumen Breve * <span className="font-normal text-stone-400 normal-case">(1–2 frases para la tarjeta y campo "Resumen" de CYTED)</span>
                                </label>
                                <textarea
                                    required
                                    rows={2}
                                    placeholder="Síntesis corta que aparece en el listado principal de ripcel.com y CYTED..."
                                    value={form.summary}
                                    onChange={e => setForm({ ...form, summary: e.target.value })}
                                    className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>

                            {form.category === 'Evento' && (
                                <div className="md:col-span-3 grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-xl bg-amber-50/70 border border-amber-200">
                                    <div className="md:col-span-3 text-[10px] font-mono uppercase tracking-wider font-bold text-amber-900">
                                        📅 Campos específicos de Eventos (Portal CYTED) · La "Fecha" superior se usa como Inicio
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1">
                                            Fecha de Fin (CYTED)
                                        </label>
                                        <input
                                            type="date"
                                            value={form.endDate || form.date}
                                            onChange={e => setForm({ ...form, endDate: e.target.value })}
                                            className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                                        />
                                    </div>
                                    <div className="md:col-span-2">
                                        <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1">
                                            Localidad / Sede (CYTED) *
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="Ej. Instituto de Ingeniería, UNAM – Ciudad de México (o Virtual - Google Meet)"
                                            value={form.location}
                                            onChange={e => setForm({ ...form, location: e.target.value })}
                                            className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                                        />
                                    </div>
                                </div>
                            )}

                            {form.category === 'Publicación' && (
                                <div className="md:col-span-3 grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-xl bg-indigo-50/60 border border-indigo-200">
                                    <div className="md:col-span-3 text-[10px] font-mono uppercase tracking-wider font-bold text-indigo-800">
                                        📚 Campos específicos de Publicaciones (Portal CYTED)
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1">
                                            Tipo de publicación *
                                        </label>
                                        <select
                                            value={form.publicationType}
                                            onChange={e => setForm({ ...form, publicationType: e.target.value })}
                                            className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                        >
                                            {PUBLICATION_TYPES.map(pt => (
                                                <option key={pt} value={pt}>{pt}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1">
                                            ISBN / ISSN / DOI
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="Ej. 10.3390/en19010123 o ISSN 1996-1073"
                                            value={form.doiIsbn}
                                            onChange={e => setForm({ ...form, doiIsbn: e.target.value })}
                                            className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1">
                                            Año
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="2026"
                                            value={form.year}
                                            onChange={e => setForm({ ...form, year: e.target.value })}
                                            className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                        />
                                    </div>
                                    <div className="md:col-span-3">
                                        <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1">
                                            Autores
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="Ej. A. Romero Quete, S. Rivera Rodríguez, A. Alonso-Frank, J. M. Riquelme Santos"
                                            value={form.authors}
                                            onChange={e => setForm({ ...form, authors: e.target.value })}
                                            className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                        />
                                    </div>
                                </div>
                            )}

                            <div className="md:col-span-3">
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1">
                                    {form.category === 'Publicación' ? 'Prólogo / Abstract Completo' : 'Descripción Completa'}{' '}
                                    <span className="font-normal text-stone-400 normal-case">
                                        {form.category === 'Publicación'
                                            ? '(Opcional · Texto para el campo "Prólogo" de Publicaciones en CYTED)'
                                            : '(Opcional · Cuerpo completo para el campo "Descripción" de CYTED)'}
                                    </span>
                                </label>
                                <textarea
                                    rows={5}
                                    placeholder="Desarrollo completo de la noticia, participantes, acuerdos o detalles del evento..."
                                    value={form.description}
                                    onChange={e => setForm({ ...form, description: e.target.value })}
                                    className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>

                            <div>
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1">
                                    Fuente / Entidad *
                                </label>
                                <input
                                    type="text"
                                    required
                                    placeholder="Ej. Red RIPCEL - Eje 4, UNAM, CYTED..."
                                    value={form.source}
                                    onChange={e => setForm({ ...form, source: e.target.value })}
                                    className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>

                            <div>
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1">
                                    País (opcional)
                                </label>
                                <select
                                    value={form.country}
                                    onChange={e => setForm({ ...form, country: e.target.value })}
                                    className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                                >
                                    <option value="">Iberoamérica / Regional</option>
                                    {RIPCEL_COUNTRIES.map(c => (
                                        <option key={c} value={c}>{c}</option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1">
                                    Enlace externo (URL opcional)
                                </label>
                                <input
                                    type="url"
                                    placeholder="https://www.linkedin.com/... o nota oficial"
                                    value={form.link}
                                    onChange={e => setForm({ ...form, link: e.target.value })}
                                    className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100">
                            <label className="inline-flex items-center gap-2 text-xs text-stone-600 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={form.publishedInCyted}
                                    onChange={e => setForm({ ...form, publishedInCyted: e.target.checked })}
                                    className="rounded border-stone-300 text-teal-700 focus:ring-teal-500"
                                />
                                <span>Ya fue espejada en el portal oficial de CYTED</span>
                            </label>

                            <div className="flex items-center gap-3">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowForm(false);
                                        setEditingId(null);
                                    }}
                                    className="px-4 py-2 text-xs font-semibold text-stone-600 hover:text-stone-900"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="px-5 py-2.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold rounded-xl shadow-sm transition-all disabled:opacity-50"
                                >
                                    {saving ? 'Guardando...' : editingId ? 'Guardar Cambios' : 'Publicar en ripcel.com'}
                                </button>
                            </div>
                        </div>
                    </form>
                )}

                {/* Filters */}
                <div className="bg-white p-4 rounded-xl shadow-sm border border-stone-200 mb-6 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                        <select
                            className="w-full sm:w-56 px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white text-stone-700 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500"
                            value={filterCountry}
                            onChange={(e) => setFilterCountry(e.target.value)}
                        >
                            <option value="__all__">{t('news.allCountries')}</option>
                            {countries.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>

                        <select
                            className="w-full sm:w-48 px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white text-stone-700 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500"
                            value={filterCategory}
                            onChange={(e) => setFilterCategory(e.target.value as '__all__' | NewsCategory)}
                        >
                            <option value="__all__">Todas las secciones</option>
                            {NEWS_CATEGORIES.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                        </select>
                    </div>

                    <div className="text-xs text-stone-400 font-mono">
                        {loadingCloud ? 'Sincronizando noticias...' : `${filtered.length} publicaciones`}
                    </div>
                </div>

                {/* Timeline */}
                <div className="space-y-4">
                    {filtered.map(item => {
                        const isExpanded = Boolean(expandedIds[item.id]);
                        return (
                            <div key={item.id} className="bg-white rounded-xl border border-stone-200 p-5 hover:shadow-md hover:border-teal-200 transition-all group">
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-xs text-teal-700 font-bold">{formatDate(item.date)}</span>
                                        <span className="hidden sm:inline text-stone-300">·</span>
                                        <span className="text-xs text-stone-500 font-medium">{item.source}</span>
                                        {item.category && (
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-teal-800 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                                                {item.category}
                                            </span>
                                        )}
                                        {item.country && (
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 w-max">
                                                {item.country}
                                            </span>
                                        )}
                                        {item.highlight && (
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                                                ★ {item.highlight}
                                            </span>
                                        )}
                                        {canManage && item.isFromCloud && (
                                            <button
                                                type="button"
                                                onClick={() => handleToggleCytedStatus(item)}
                                                className={`text-[10px] font-mono px-2 py-0.5 rounded border transition-colors ${
                                                    item.publishedInCyted
                                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 font-bold'
                                                        : 'bg-stone-100 text-stone-500 border-stone-200 hover:bg-amber-50 hover:text-amber-800'
                                                }`}
                                                title="Haz clic para cambiar el estado de espejo en CYTED"
                                            >
                                                {item.publishedInCyted ? '✓ En CYTED' : '○ Pendiente CYTED'}
                                            </button>
                                        )}
                                    </div>

                                    {canManage && (
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => setCytedModalItem(item)}
                                                className="px-2.5 py-1 text-[11px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-lg border border-emerald-200 transition-colors"
                                                title="Abrir asistente para copiar los campos al portal de CYTED"
                                            >
                                                📋 Copiar para CYTED
                                            </button>
                                            {item.isFromCloud && (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleOpenEdit(item)}
                                                        className="px-2.5 py-1 text-[11px] font-semibold bg-stone-100 hover:bg-teal-50 text-stone-700 hover:text-teal-800 rounded-lg border border-stone-200 transition-colors"
                                                    >
                                                        ✏️ Editar
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDelete(item)}
                                                        className="px-2.5 py-1 text-[11px] font-semibold bg-stone-100 hover:bg-rose-50 text-stone-700 hover:text-rose-700 rounded-lg border border-stone-200 transition-colors"
                                                    >
                                                        🗑️ Eliminar
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    )}
                                </div>

                                <h3 className="text-base font-bold text-stone-800 mb-2 group-hover:text-teal-700 transition-colors leading-snug">
                                    {item.title}
                                </h3>
                                {item.category === 'Evento' && (item.location || item.endDate) && (
                                    <div className="mb-2.5 flex flex-wrap items-center gap-3 text-xs text-amber-900 bg-amber-50/70 border border-amber-200 rounded-lg px-3 py-2">
                                        <span>
                                            <strong>📅 Fechas:</strong> {formatDate(item.date)}
                                            {item.endDate && item.endDate !== item.date ? ` → ${formatDate(item.endDate)}` : ''}
                                        </span>
                                        {item.location && (
                                            <span>
                                                <strong>📍 Localidad:</strong> {item.location}
                                            </span>
                                        )}
                                    </div>
                                )}
                                {(item.authors || item.doiIsbn || item.publicationType) && (
                                    <div className="mb-2.5 flex flex-wrap items-center gap-2 text-xs text-stone-600 bg-indigo-50/50 border border-indigo-100 rounded-lg px-3 py-2">
                                        {item.publicationType && (
                                            <span className="font-bold text-indigo-800">{item.publicationType}</span>
                                        )}
                                        {item.authors && (
                                            <span>· <strong>Autores:</strong> {item.authors}</span>
                                        )}
                                        {item.doiIsbn && (
                                            <span className="font-mono text-[11px] bg-white px-2 py-0.5 rounded border border-indigo-200 text-indigo-900">
                                                {item.doiIsbn}
                                            </span>
                                        )}
                                    </div>
                                )}
                                <p className="text-sm text-stone-600 leading-relaxed whitespace-pre-line">{item.summary}</p>

                                {item.description && (
                                    <div className="mt-2">
                                        {isExpanded && (
                                            <div className="mt-3 p-4 bg-stone-50 border border-stone-200/80 rounded-xl text-sm text-stone-700 leading-relaxed whitespace-pre-line">
                                                {item.description}
                                            </div>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => setExpandedIds(prev => ({ ...prev, [item.id]: !prev[item.id] }))}
                                            className="mt-2 text-xs font-bold text-teal-700 hover:text-teal-900"
                                        >
                                            {isExpanded ? '▲ Ocultar descripción completa' : '▼ Leer descripción completa'}
                                        </button>
                                    </div>
                                )}

                                {item.link && item.link !== '#' && (
                                    <div className="mt-3 pt-3 border-t border-stone-100">
                                        <a
                                            href={item.link}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:text-teal-900"
                                        >
                                            Ver enlace / noticia completa ↗
                                        </a>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>

                {filtered.length === 0 && (
                    <div className="text-center py-16 text-stone-500">
                        {t('news.empty')}
                    </div>
                )}
            </div>
        </div>
    );
};
