import React, { useState, useMemo, useEffect } from 'react';
import { newsData, NewsItem } from '../data/news';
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

const emptyForm = () => ({
    title: '',
    summary: '',
    date: new Date().toISOString().split('T')[0],
    source: 'Red RIPCEL - Eje 4',
    country: '',
    link: ''
});

export const News: React.FC<NewsProps> = ({ userProfile }) => {
    const { language, t } = useLanguage();
    const [filterCountry, setFilterCountry] = useState('__all__');
    const [cloudNews, setCloudNews] = useState<NewsItem[]>([]);
    const [loadingCloud, setLoadingCloud] = useState(true);

    // Editor state
    const [showForm, setShowForm] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [form, setForm] = useState(emptyForm());
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState<string | null>(null);

    const canManage = Boolean(
        userProfile &&
        (userProfile.role === 'admin' || (userProfile.approved && userProfile.canManageNews))
    );

    const showToast = (msg: string) => {
        setToast(msg);
        setTimeout(() => setToast(null), 4000);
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
                    date: raw.date || new Date().toISOString().split('T')[0],
                    source: raw.source || 'Red RIPCEL',
                    country: raw.country || undefined,
                    link: raw.link || '#',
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
        if (filterCountry === '__all__') return allNews;
        return allNews.filter(n => n.country === filterCountry);
    }, [filterCountry, allNews]);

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
            title: item.title,
            summary: item.summary,
            date: item.date,
            source: item.source,
            country: item.country || '',
            link: item.link === '#' ? '' : item.link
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
                title: form.title.trim(),
                summary: form.summary.trim(),
                date: form.date || new Date().toISOString().split('T')[0],
                source: form.source.trim() || 'Red RIPCEL',
                country: form.country || '',
                link: form.link.trim() || '#',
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

    return (
        <div className="bg-stone-50 min-h-screen py-10">
            {toast && (
                <div className="fixed bottom-5 right-5 z-50 bg-stone-900 text-white text-xs px-4 py-3 rounded-xl shadow-xl flex items-center gap-2 font-mono">
                    <span className="w-2 h-2 rounded-full bg-teal-400 animate-pulse"></span>
                    {toast}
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

                {/* Create / Edit News Form */}
                {canManage && showForm && (
                    <form
                        onSubmit={handleSubmit}
                        className="bg-white border border-teal-200 rounded-2xl p-6 shadow-editorial mb-8 space-y-4"
                    >
                        <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                            <div>
                                <span className="text-[10px] font-mono uppercase tracking-widest text-teal-700 font-bold bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                                    Gestión de Noticias · Eje 4
                                </span>
                                <h2 className="text-lg font-bold text-stone-900 mt-1">
                                    {editingId ? 'Editar Noticia' : 'Nueva Noticia para RIPCEL'}
                                </h2>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="md:col-span-2">
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1">
                                    Título de la Noticia *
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

                            <div>
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1">
                                    Fecha de Publicación *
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
                                    <option value="">Iberoamérica / Regional (Sin país específico)</option>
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
                                    placeholder="https://www.linkedin.com/... o enlace a nota oficial"
                                    value={form.link}
                                    onChange={e => setForm({ ...form, link: e.target.value })}
                                    className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>

                            <div className="md:col-span-2">
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1">
                                    Resumen / Desarrollo de la Noticia *
                                </label>
                                <textarea
                                    required
                                    rows={4}
                                    placeholder="Describe los puntos principales del anuncio, evento o publicación..."
                                    value={form.summary}
                                    onChange={e => setForm({ ...form, summary: e.target.value })}
                                    className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>
                        </div>

                        <div className="flex items-center justify-end gap-3 pt-2">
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
                    </form>
                )}

                {/* Filter */}
                <div className="bg-white p-4 rounded-xl shadow-sm border border-stone-200 mb-6 flex flex-wrap items-center justify-between gap-3">
                    <select
                        className="w-full sm:w-64 px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white text-stone-700 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500"
                        value={filterCountry}
                        onChange={(e) => setFilterCountry(e.target.value)}
                    >
                        <option value="__all__">{t('news.allCountries')}</option>
                        {countries.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>

                    <div className="text-xs text-stone-400 font-mono">
                        {loadingCloud ? 'Sincronizando noticias...' : `${filtered.length} noticias publicadas`}
                    </div>
                </div>

                {/* Timeline */}
                <div className="space-y-4">
                    {filtered.map(item => (
                        <div key={item.id} className="bg-white rounded-xl border border-stone-200 p-5 hover:shadow-md hover:border-teal-200 transition-all group">
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-xs text-teal-700 font-bold">{formatDate(item.date)}</span>
                                    <span className="hidden sm:inline text-stone-300">·</span>
                                    <span className="text-xs text-stone-500 font-medium">{item.source}</span>
                                    {item.country && (
                                        <>
                                            <span className="hidden sm:inline text-stone-300">·</span>
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 w-max">
                                                {item.country}
                                            </span>
                                        </>
                                    )}
                                    {item.isFromCloud && (
                                        <span className="text-[10px] font-mono text-teal-700 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                                            Actualización RIPCEL
                                        </span>
                                    )}
                                </div>

                                {canManage && item.isFromCloud && (
                                    <div className="flex items-center gap-2">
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
                                    </div>
                                )}
                            </div>

                            <h3 className="text-base font-bold text-stone-800 mb-2 group-hover:text-teal-700 transition-colors leading-snug">
                                {item.title}
                            </h3>
                            <p className="text-sm text-stone-500 leading-relaxed whitespace-pre-line">{item.summary}</p>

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
                    ))}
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
