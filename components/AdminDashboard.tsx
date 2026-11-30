import React, { useEffect, useState } from 'react';
import { db } from '../firebase';
import { 
  collection, 
  query, 
  where, 
  getDocs, 
  updateDoc, 
  deleteDoc, 
  doc 
} from 'firebase/firestore';
import { UsersIcon, BriefcaseIcon } from './Icons';

export const AdminDashboard: React.FC = () => {
  const [pendingUsers, setPendingUsers] = useState<any[]>([]);
  const [approvedUsers, setApprovedUsers] = useState<any[]>([]);
  const [pendingCommunities, setPendingCommunities] = useState<any[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loadingCommunities, setLoadingCommunities] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  const fetchPendingData = async () => {
    try {
      // 1. Fetch all users and split pending vs approved
      const allUsersSnap = await getDocs(collection(db, 'users'));
      const allUsers = allUsersSnap.docs.map(d => ({
        id: d.id,
        ...d.data()
      }));
      setPendingUsers(allUsers.filter((u: any) => !u.approved));
      setApprovedUsers(
        allUsers
          .filter((u: any) => u.approved)
          .sort((a: any, b: any) => (a.name || '').localeCompare(b.name || ''))
      );
      setLoadingUsers(false);

      // 2. Fetch pending communities
      const commsQuery = query(collection(db, 'communities'), where('approved', '==', false));
      const commsSnapshot = await getDocs(commsQuery);
      const commsList = commsSnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setPendingCommunities(commsList);
      setLoadingCommunities(false);
    } catch (err) {
      console.error("Error fetching admin data:", err);
    }
  };

  useEffect(() => {
    fetchPendingData();
  }, []);

  const approveUser = async (userId: string) => {
    try {
      await updateDoc(doc(db, 'users', userId), { approved: true });
      setMessage('Usuario aprobado con éxito.');
      const target = pendingUsers.find(u => u.id === userId);
      setPendingUsers(pendingUsers.filter(u => u.id !== userId));
      if (target) {
        setApprovedUsers([...approvedUsers, { ...target, approved: true }]);
      }
    } catch (err) {
      console.error(err);
      alert('Error al aprobar el usuario.');
    }
  };

  const toggleNewsEditor = async (user: any) => {
    const nextVal = !Boolean(user.canManageNews);
    try {
      await updateDoc(doc(db, 'users', user.id), { canManageNews: nextVal });
      setApprovedUsers(approvedUsers.map(u => u.id === user.id ? { ...u, canManageNews: nextVal } : u));
      setMessage(
        nextVal
          ? `Permiso de Editor de Noticias (Eje 4) habilitado para ${user.name}.`
          : `Permiso de Editor de Noticias revocado para ${user.name}.`
      );
    } catch (err) {
      console.error(err);
      alert('Error al actualizar el permiso de edición de noticias.');
    }
  };

  const approveCommunity = async (commId: string) => {
    try {
      await updateDoc(doc(db, 'communities', commId), { approved: true });
      setMessage('Comunidad aprobada y publicada en el Atlas.');
      setPendingCommunities(pendingCommunities.filter(c => c.id !== commId));
    } catch (err) {
      console.error(err);
      alert('Error al aprobar la comunidad.');
    }
  };

  const rejectCommunity = async (commId: string) => {
    if (!window.confirm('¿Estás seguro de que deseas rechazar y eliminar esta propuesta?')) return;
    try {
      await deleteDoc(doc(db, 'communities', commId));
      setMessage('Propuesta rechazada y eliminada.');
      setPendingCommunities(pendingCommunities.filter(c => c.id !== commId));
    } catch (err) {
      console.error(err);
      alert('Error al rechazar la comunidad.');
    }
  };

  return (
    <div className="bg-ivory-50 min-h-screen py-12 px-6 flex-grow">
      <div className="max-w-4xl mx-auto w-full">
        {/* Header */}
        <div className="text-center mb-10">
          <h2 className="text-3xl font-black text-ink mb-2 font-display">
            Panel de Administración Científica
          </h2>
          <p className="text-xs text-ink/65 font-mono uppercase tracking-wider">
            Moderación de perfiles y validación de comunidades
          </p>
        </div>

        {message && (
          <div className="mb-6 p-4 bg-teal-50 border border-teal-200 text-teal-800 text-xs rounded-xl font-sans text-center">
            {message}
          </div>
        )}

        <div className="grid grid-cols-1 gap-8">
          
          {/* Section 1: Pending Users */}
          <div className="bg-white rounded-2xl border border-stone-200 shadow-editorial p-6">
            <div className="flex items-center gap-3 border-b hairline pb-3 mb-4">
              <UsersIcon className="h-5 w-5 text-moss-700" />
              <h4 className="font-display text-lg text-ink font-semibold">Investigadores Pendientes de Aprobación</h4>
            </div>

            {loadingUsers ? (
              <div className="text-center py-6 text-sm text-ink/50 font-mono">Cargando investigadores...</div>
            ) : pendingUsers.length === 0 ? (
              <div className="text-center py-6 text-sm text-ink/40 font-mono">No hay perfiles pendientes de moderación.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left font-sans text-xs">
                  <thead>
                    <tr className="bg-stone-50 border-b hairline text-ink/50 uppercase font-mono tracking-wider">
                      <th className="py-3 px-4">Nombre</th>
                      <th className="py-3 px-4">Institución / Universidad</th>
                      <th className="py-3 px-4">Cargo / Rol</th>
                      <th className="py-3 px-4">País</th>
                      <th className="py-3 px-4">Email</th>
                      <th className="py-3 px-4 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y hairline text-ink/80">
                    {pendingUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-stone-50/50">
                        <td className="py-3.5 px-4 font-semibold">{u.name}</td>
                        <td className="py-3.5 px-4">{u.institution}</td>
                        <td className="py-3.5 px-4 font-medium text-moss-800">{u.position || u.cargo || 'Investigador'}</td>
                        <td className="py-3.5 px-4">{u.country}</td>
                        <td className="py-3.5 px-4 font-mono">{u.email}</td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            onClick={() => approveUser(u.id)}
                            className="px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-full text-[10px] font-mono uppercase tracking-wider transition-all"
                          >
                            Aprobar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Section 2: Pending Communities */}
          <div className="bg-white rounded-2xl border border-stone-200 shadow-editorial p-6">
            <div className="flex items-center gap-3 border-b hairline pb-3 mb-4">
              <BriefcaseIcon className="h-5 w-5 text-moss-700" />
              <h4 className="font-display text-lg text-ink font-semibold">Propuestas de Comunidades Energéticas</h4>
            </div>

            {loadingCommunities ? (
              <div className="text-center py-6 text-sm text-ink/50 font-mono">Cargando propuestas...</div>
            ) : pendingCommunities.length === 0 ? (
              <div className="text-center py-6 text-sm text-ink/40 font-mono">No hay propuestas de comunidades pendientes.</div>
            ) : (
              <div className="space-y-4">
                {pendingCommunities.map((c) => (
                  <div key={c.id} className="p-5 border hairline rounded-xl hover:shadow-soft transition-all bg-ivory-50/20">
                    <div className="flex flex-col md:flex-row justify-between md:items-start gap-4">
                      <div>
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-bold uppercase tracking-wider border border-amber-200">
                            {c.status}
                          </span>
                          <span className="text-xs text-ink/55 font-mono">
                            País: <strong>{c.country}</strong> | Coordenadas: [{c.location.lat}, {c.location.lng}]
                          </span>
                        </div>
                        <h5 className="font-display text-xl text-ink font-semibold">{c.name}</h5>
                        <p className="text-xs text-ink/75 leading-relaxed mt-2 max-w-2xl">{c.description}</p>
                        
                        {/* Summary of 4D indicators */}
                        <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-4 text-[10px] border-t hairline pt-3 font-mono">
                          <div>
                            <span className="text-ink/40 font-bold block uppercase tracking-wider mb-0.5">Tecnología:</span>
                            <span className="text-ink/80">{(c.dimensionTechnology?.techTypes || []).join(', ') || 'N/D'}</span>
                          </div>
                          <div>
                            <span className="text-ink/40 font-bold block uppercase tracking-wider mb-0.5">Gobernanza:</span>
                            <span className="text-ink/80">{c.dimensionGovernance?.legalForm || 'N/D'}</span>
                          </div>
                          <div>
                            <span className="text-ink/40 font-bold block uppercase tracking-wider mb-0.5">Regulación:</span>
                            <span className="text-ink/80">{c.dimensionRegulatoryFinancial?.legalFramework || 'N/D'}</span>
                          </div>
                          <div>
                            <span className="text-ink/40 font-bold block uppercase tracking-wider mb-0.5">Apropiación:</span>
                            <span className="text-ink/80">{c.dimensionSocialAppropriation?.energyPovertyReduction ? 'Mitiga Pobreza' : 'N/D'}</span>
                          </div>
                        </div>
                      </div>
                      
                      <div className="flex md:flex-col gap-2 flex-shrink-0">
                        <button
                          onClick={() => approveCommunity(c.id)}
                          className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-full text-[10px] font-mono uppercase tracking-wider transition-all"
                        >
                          Aprobar y Publicar
                        </button>
                        <button
                          onClick={() => rejectCommunity(c.id)}
                          className="px-4 py-2 border border-red-200 hover:bg-red-50 text-red-700 font-semibold rounded-full text-[10px] font-mono uppercase tracking-wider transition-all"
                        >
                          Rechazar
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Section 3: News Editors Management (Eje 4) */}
          <div className="bg-white rounded-2xl border border-stone-200 shadow-editorial p-6">
            <div className="flex items-center justify-between border-b hairline pb-3 mb-4">
              <div className="flex items-center gap-3">
                <UsersIcon className="h-5 w-5 text-teal-700" />
                <div>
                  <h4 className="font-display text-lg text-ink font-semibold">Editores de Noticias (Eje 4 y Administradores)</h4>
                  <p className="text-[11px] text-ink/55">
                    Habilita a investigadores aprobados para publicar, editar y eliminar noticias en ripcel.com.
                  </p>
                </div>
              </div>
            </div>

            {loadingUsers ? (
              <div className="text-center py-6 text-sm text-ink/50 font-mono">Cargando investigadores aprobados...</div>
            ) : approvedUsers.length === 0 ? (
              <div className="text-center py-6 text-sm text-ink/40 font-mono">No hay investigadores aprobados aún.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left font-sans text-xs">
                  <thead>
                    <tr className="bg-stone-50 border-b hairline text-ink/50 uppercase font-mono tracking-wider">
                      <th className="py-3 px-4">Nombre</th>
                      <th className="py-3 px-4">Institución / País</th>
                      <th className="py-3 px-4">Rol</th>
                      <th className="py-3 px-4 text-right">Acceso Noticias (Eje 4)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y hairline text-ink/80">
                    {approvedUsers.map((u) => {
                      const isAdminUser = u.role === 'admin';
                      const hasNewsPerm = isAdminUser || Boolean(u.canManageNews);
                      return (
                        <tr key={u.id} className="hover:bg-stone-50/50">
                          <td className="py-3 px-4">
                            <div className="font-semibold">{u.name}</div>
                            <div className="text-[10px] text-ink/50 font-mono">{u.email}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div>{u.institution || '—'}</div>
                            <div className="text-[10px] text-ink/50">{u.country || ''}</div>
                          </td>
                          <td className="py-3 px-4">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase ${
                              isAdminUser ? 'bg-teal-100 text-teal-800' : 'bg-stone-100 text-stone-700'
                            }`}>
                              {isAdminUser ? 'Admin' : 'Investigador'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            {isAdminUser ? (
                              <span className="text-[10px] font-mono text-teal-700 font-bold">
                                ✓ Acceso total (Admin)
                              </span>
                            ) : (
                              <button
                                onClick={() => toggleNewsEditor(u)}
                                className={`px-3.5 py-1.5 rounded-full text-[10px] font-mono uppercase tracking-wider font-bold transition-all ${
                                  hasNewsPerm
                                    ? 'bg-amber-50 hover:bg-rose-50 text-amber-800 hover:text-rose-700 border border-amber-300'
                                    : 'bg-teal-700 hover:bg-teal-800 text-white'
                                }`}
                              >
                                {hasNewsPerm ? '✓ Editor Activo (Revocar)' : '＋ Habilitar Editor'}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

        </div>
      </div>
    </div>
  );
};
