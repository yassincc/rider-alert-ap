
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { RiderAlert, GeoLocation, AppState, AlertType, UserTrack } from './types';
import { ALERT_EXPIRY_MS, ICONS } from './constants';
import MapComponent from './components/MapComponent';
import AlertForm from './components/AlertForm';
import { notificationService } from './services/notificationService';
import { v4 as uuidv4 } from 'uuid';

const SELF_ID = 'user-' + uuidv4().slice(0, 8);

const App: React.FC = () => {
  const [state, setState] = useState<AppState>({
    alerts: [],
    users: [],
    isSelectingPickMethod: false,
    isAddingAlert: false,
    selectedLocation: null,
    focusedAlertId: null,
    isAdmin: false,
    isAppDisabled: false, // Kill Switch state
    currentUserLocation: null,
    isSelfBlocked: false,
    showAdminLogin: false
  });

  const [adminAuth, setAdminAuth] = useState({ user: '', pass: '', error: '' });
  const [isInitializing, setIsInitializing] = useState(true);
  const [toast, setToast] = useState<{ message: string; type: string } | null>(null);

  const alertAudio = useRef<HTMLAudioElement | null>(null);

  // 1. المزامنة والبدء
  useEffect(() => {
    const init = async () => {
      alertAudio.current = new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3');
      
      if (localStorage.getItem('is_admin') === 'true') {
        setState(prev => ({ ...prev, isAdmin: true }));
      }

      // محاكاة حالة التطبيق (تعطيل/تفعيل)
      const isDisabled = localStorage.getItem('app_disabled') === 'true';
      setState(prev => ({ ...prev, isAppDisabled: isDisabled }));

      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
            setState(prev => ({ ...prev, currentUserLocation: loc }));
            setIsInitializing(false);
          },
          () => setIsInitializing(false),
          { enableHighAccuracy: true }
        );

        navigator.geolocation.watchPosition((pos) => {
          const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setState(prev => ({ ...prev, currentUserLocation: loc }));
        });
      } else {
        setIsInitializing(false);
      }

      notificationService.subscribe((alert: RiderAlert) => {
        setState(prev => {
          if (prev.isSelfBlocked) return prev;
          alertAudio.current?.play().catch(() => {});
          return { ...prev, alerts: [alert, ...prev.alerts], focusedAlertId: alert.id };
        });
        showToast(`⚠️ تنبيه عاجل: ${alert.type}`, 'URGENT');
      });

      notificationService.onHeartbeat((heartbeatUser: UserTrack) => {
        setState(prev => {
          if (!prev.isAdmin) return prev;
          const userIndex = prev.users.findIndex(u => u.id === heartbeatUser.id);
          const updatedUsers = [...prev.users];
          if (userIndex > -1) {
            updatedUsers[userIndex] = { ...heartbeatUser, isBlocked: updatedUsers[userIndex].isBlocked };
          } else {
            updatedUsers.push(heartbeatUser);
          }
          return { ...prev, users: updatedUsers };
        });
      });
    };
    init();
  }, []);

  // 2. إرسال نبضات الموقع (Heartbeat)
  useEffect(() => {
    if (state.currentUserLocation && !state.isSelfBlocked && !state.isAppDisabled) {
      const sendUpdate = () => {
        const heartbeat: UserTrack = {
          id: SELF_ID,
          name: `سائق ${SELF_ID.split('-')[1]}`,
          location: state.currentUserLocation!,
          lastActive: Date.now(),
          joinedAt: Date.now() - 3600000,
          isBlocked: false,
          reportCount: state.alerts.filter(a => a.reporterId === 'self').length
        };
        notificationService.sendHeartbeat(heartbeat);
      };

      sendUpdate();
      const interval = setInterval(sendUpdate, 15000); // تحديث كل 15 ثانية للمدير
      return () => clearInterval(interval);
    }
  }, [state.currentUserLocation, state.isSelfBlocked, state.isAppDisabled, state.alerts]);

  const showToast = (message: string, type: string) => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const handleAdminLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (adminAuth.user === '123456' && adminAuth.pass === '123456') {
      localStorage.setItem('is_admin', 'true');
      setState(prev => ({ ...prev, isAdmin: true, showAdminLogin: false }));
      showToast("تم الدخول بصلاحية المسؤول", "SUCCESS");
    } else {
      setAdminAuth(p => ({ ...p, error: "البيانات خاطئة!" }));
    }
  };

  const logoutAdmin = () => {
    localStorage.removeItem('is_admin');
    setState(prev => ({ ...prev, isAdmin: false }));
  };

  const toggleUserBlock = (id: string) => {
    setState(prev => ({
      ...prev,
      users: prev.users.map(u => u.id === id ? { ...u, isBlocked: !u.isBlocked } : u)
    }));
  };

  const toggleKillSwitch = () => {
    const newState = !state.isAppDisabled;
    localStorage.setItem('app_disabled', newState.toString());
    setState(prev => ({ ...prev, isAppDisabled: newState }));
    showToast(newState ? "تم تعطيل النظام عالمياً" : "تم تفعيل النظام بنجاح", "SUCCESS");
  };

  const submitAlert = (alert: RiderAlert) => {
    setState(prev => ({ ...prev, alerts: [alert, ...prev.alerts], isAddingAlert: false, selectedLocation: null }));
    notificationService.sendGlobalAlert(alert);
    showToast("تم إرسال البلاغ بنجاح", "SUCCESS");
  };

  if (isInitializing) {
    return (
      <div className="h-screen bg-[#020617] flex flex-col items-center justify-center font-['Cairo']">
        <div className="w-20 h-20 border-8 border-red-600 border-t-transparent rounded-full animate-spin mb-6 shadow-2xl shadow-red-600/20"></div>
        <p className="text-white text-xl font-black animate-pulse tracking-widest uppercase">Initializing Radar...</p>
      </div>
    );
  }

  // شاشة التعطيل (Kill Switch Screen)
  if (state.isAppDisabled && !state.isAdmin) {
    return (
      <div className="h-screen w-screen bg-[#020617] flex flex-col items-center justify-center p-10 text-center font-['Cairo']">
         <div className="w-32 h-32 bg-red-600/10 text-red-500 rounded-full flex items-center justify-center mb-8 border-4 border-red-600 animate-pulse">
            <svg className="w-16 h-16" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
         </div>
         <h1 className="text-4xl font-black text-white mb-4">النظام معطل حالياً</h1>
         <p className="text-slate-400 max-w-md text-lg font-bold leading-relaxed">نأسف للإزعاج، النظام قيد الصيانة أو تم تعطيله من قبل الإدارة المركزية لدواعي أمنية.</p>
         <button onClick={() => setState(p => ({ ...p, showAdminLogin: true }))} className="mt-10 text-slate-700 text-xs hover:text-white transition-colors">دخول المسؤولين فقط</button>
         
         {state.showAdminLogin && (
            <div className="fixed inset-0 z-[10001] bg-black/98 backdrop-blur-3xl flex items-center justify-center p-6 text-center">
              <div className="bg-[#0c111d] w-full max-w-sm p-14 rounded-[4rem] border border-slate-800 shadow-2xl relative">
                <button onClick={() => setState(p => ({ ...p, showAdminLogin: false }))} className="absolute top-10 right-10 text-slate-600 text-2xl">×</button>
                <h2 className="text-2xl font-black text-white mb-10">نظام الطوارئ</h2>
                <form onSubmit={handleAdminLogin} className="space-y-4">
                  <input type="text" placeholder="المعرف" className="w-full bg-slate-900 border border-slate-800 p-5 rounded-2xl text-white text-center font-black" value={adminAuth.user} onChange={e => setAdminAuth(p => ({ ...p, user: e.target.value }))} />
                  <input type="password" placeholder="كلمة المرور" className="w-full bg-slate-900 border border-slate-800 p-5 rounded-2xl text-white text-center font-black" value={adminAuth.pass} onChange={e => setAdminAuth(p => ({ ...p, pass: e.target.value }))} />
                  <button type="submit" className="w-full bg-red-600 p-5 rounded-2xl font-black text-white shadow-xl mt-6">تفعيل السيطرة</button>
                </form>
              </div>
            </div>
         )}
      </div>
    );
  }

  // --- ADMIN MODE (DASHBOARD + RADAR) ---
  if (state.isAdmin) {
    return (
      <div className="h-screen w-screen bg-[#05070a] flex flex-col font-['Cairo'] text-right overflow-hidden">
        <header className="p-6 bg-[#0c111d] border-b border-slate-800 flex justify-between items-center z-[50] shadow-2xl">
          <div className="flex items-center gap-4">
            <div className="bg-amber-500 p-3 rounded-2xl text-slate-950 shadow-lg shadow-amber-500/20">{ICONS.LOCK}</div>
            <div>
              <h1 className="text-xl lg:text-2xl font-black text-white">لوحة <span className="text-amber-500">التحكم والسيطرة</span></h1>
              <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest">Admin Dashboard & Live Radar</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <button 
              onClick={toggleKillSwitch}
              className={`px-6 py-3 rounded-xl font-black text-xs transition-all flex items-center gap-2 shadow-lg ${state.isAppDisabled ? 'bg-emerald-600 text-white' : 'bg-red-600/10 text-red-500 border border-red-600/30'}`}
            >
              {state.isAppDisabled ? 'تفعيل النظام عالمياً' : 'إيقاف النظام (Kill Switch)'}
            </button>
            <button onClick={logoutAdmin} className="bg-slate-800 text-white px-6 py-3 rounded-xl font-bold hover:bg-white hover:text-slate-950 transition-all shadow-lg active:scale-95">خروج</button>
          </div>
        </header>

        <main className="flex-1 flex overflow-hidden relative">
          {/* Dashboard Stats & User List Sidebar */}
          <aside className="hidden lg:flex w-[450px] bg-[#0c111d] border-l border-slate-800 flex-col p-8 overflow-y-auto">
            {/* إحصائيات علوية */}
            <div className="grid grid-cols-3 gap-4 mb-10">
              <div className="bg-slate-900/80 p-5 rounded-[2rem] border border-slate-800 text-center">
                <p className="text-[9px] text-slate-500 font-black mb-2 uppercase">المتصلون</p>
                <p className="text-2xl font-black text-emerald-500">{state.users.length}</p>
              </div>
              <div className="bg-slate-900/80 p-5 rounded-[2rem] border border-slate-800 text-center">
                <p className="text-[9px] text-slate-500 font-black mb-2 uppercase">بلاغات</p>
                <p className="text-2xl font-black text-red-500">{state.alerts.length}</p>
              </div>
              <div className="bg-slate-900/80 p-5 rounded-[2rem] border border-slate-800 text-center">
                <p className="text-[9px] text-slate-500 font-black mb-2 uppercase">جدد</p>
                <p className="text-2xl font-black text-amber-500">14</p>
              </div>
            </div>
            
            <h3 className="text-sm font-black text-slate-400 mb-6 flex items-center justify-between px-2">
              <span>إدارة المستخدمين النشطين</span>
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            </h3>

            <div className="space-y-4">
              {state.users.length === 0 && <p className="text-slate-700 text-center py-20 font-bold italic">في انتظار ظهور مستخدمين على الرادار...</p>}
              {state.users.map(u => (
                <div key={u.id} className="bg-slate-900/40 p-5 rounded-3xl border border-slate-800/50 flex items-center justify-between group hover:border-amber-500/30 transition-all">
                  <div className="flex items-center gap-4">
                    <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black ${u.isBlocked ? 'bg-red-950 text-red-500' : 'bg-amber-500/10 text-amber-500'}`}>
                      {u.name.charAt(u.name.length - 1)}
                    </div>
                    <div>
                      <p className="text-white font-black text-sm">{u.name}</p>
                      <p className="text-[10px] text-slate-500 font-bold uppercase tracking-tight">ID: {u.id}</p>
                    </div>
                  </div>
                  <button onClick={() => toggleUserBlock(u.id)} className={`px-5 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${u.isBlocked ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-900/20' : 'bg-red-600 text-white shadow-lg shadow-red-900/20 active:scale-95'}`}>
                    {u.isBlocked ? 'إلغاء الحظر' : 'حظر نهائي'}
                  </button>
                </div>
              ))}
            </div>
          </aside>

          {/* Admin Radar Map */}
          <div className="flex-1 relative z-0">
            <MapComponent 
              alerts={state.alerts} users={state.users} isPicking={false} onPick={() => {}} 
              selectedLocation={null} focusedAlertId={state.focusedAlertId} isAdminView={true} 
              currentUserLocation={state.currentUserLocation} 
            />
            {/* Overlay indicators */}
            <div className="absolute top-6 left-6 z-[1000] pointer-events-none space-y-2">
               <div className="bg-slate-950/80 backdrop-blur-md px-6 py-3 rounded-2xl border border-white/5 shadow-2xl flex items-center gap-3">
                  <div className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></div>
                  <span className="text-[10px] font-black text-white uppercase tracking-widest">Live GPS Radar Active</span>
               </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // --- USER MODE (PROFESSIONAL INTERFACE) ---
  return (
    <div className="h-screen w-screen bg-[#020617] flex flex-col font-['Cairo'] text-right overflow-hidden relative">
      
      {/* 1. Professional Branding Header */}
      <header className="absolute top-0 left-0 right-0 p-8 z-[1001] flex justify-center pointer-events-none">
        <div className="bg-slate-900/80 backdrop-blur-2xl px-12 py-5 rounded-[2.5rem] border border-white/10 shadow-[0_30px_70px_-10px_rgba(0,0,0,0.8)] flex items-center gap-6 pointer-events-auto ring-1 ring-white/5">
          <div className="w-12 h-12 bg-gradient-to-br from-red-600 to-rose-700 rounded-2xl flex items-center justify-center text-white shadow-xl shadow-red-600/30 transform -rotate-3 group hover:rotate-0 transition-transform">
            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
          </div>
          <div className="flex flex-col text-right">
            <h1 className="text-xl font-black text-white leading-none tracking-tight">ريدر <span className="text-red-500 uppercase">أليرت</span></h1>
            <p className="text-[9px] font-black text-slate-400 mt-2 uppercase tracking-[0.3em]">Advanced Warning System</p>
          </div>
        </div>
      </header>

      {/* 2. Hidden Admin Entry Button */}
      <button 
        onClick={() => setState(p => ({ ...p, showAdminLogin: true }))}
        className="absolute top-8 left-8 z-[1002] p-5 bg-slate-900/60 backdrop-blur-md rounded-full border border-white/5 text-white/10 hover:text-amber-500 transition-all shadow-xl active:scale-90"
      >
        {ICONS.LOCK}
      </button>

      {/* 3. Main Map Component */}
      <main className="flex-1 relative z-0">
        <MapComponent 
          alerts={state.alerts} users={[]} isPicking={state.isAddingAlert && !state.selectedLocation}
          onPick={(loc) => setState(p => ({ ...p, selectedLocation: loc }))}
          selectedLocation={state.selectedLocation} focusedAlertId={state.focusedAlertId}
          isAdminView={false} currentUserLocation={state.currentUserLocation}
        />
      </main>

      {/* 4. Responsive Floating Action Button (FAB) */}
      {!state.isAddingAlert && (
        <div className="absolute bottom-12 right-10 left-10 sm:left-auto sm:right-12 z-[9999] flex justify-center sm:block">
           <button 
             onClick={() => setState(p => ({ ...p, isSelectingPickMethod: true }))}
             className="w-full sm:w-auto px-12 h-24 bg-gradient-to-r from-red-600 to-rose-700 text-white rounded-[2.5rem] shadow-[0_25px_60px_-10px_rgba(220,38,38,0.6)] flex items-center justify-center gap-6 transition-all active:scale-95 ring-4 ring-white/10 group"
           >
             <div className="bg-white/10 p-3 rounded-2xl group-hover:scale-110 transition-transform">{ICONS.PLUS}</div>
             <span className="text-2xl font-black tracking-tight">إبلاغ عن خطر</span>
           </button>
        </div>
      )}

      {/* Overlays (Selection, Form, Login, Toast) */}
      {state.isSelectingPickMethod && (
        <div className="fixed inset-0 z-[10000] bg-black/90 backdrop-blur-2xl flex items-center justify-center p-8">
          <div className="bg-[#0c111d] w-full max-w-md p-12 rounded-[4rem] border border-slate-800 text-center shadow-2xl animate-in zoom-in-95 duration-300">
            <h2 className="text-3xl font-black text-white mb-10">تحديد موقع الخطر</h2>
            <div className="space-y-5">
              <button onClick={() => setState(p => ({ ...p, isSelectingPickMethod: false, isAddingAlert: true, selectedLocation: state.currentUserLocation }))} className="w-full p-8 bg-red-600 text-white rounded-3xl font-black flex items-center justify-between shadow-2xl active:scale-95 transition-transform hover:bg-red-500">
                <span className="text-xl">موقعي الحالي</span>
                {ICONS.USER}
              </button>
              <button onClick={() => setState(p => ({ ...p, isSelectingPickMethod: false, isAddingAlert: true, selectedLocation: null }))} className="w-full p-8 bg-slate-800 text-white rounded-3xl font-black flex items-center justify-between shadow-2xl active:scale-95 transition-transform hover:bg-slate-700">
                <span className="text-xl">اختيار يدوي</span>
                <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /></svg>
              </button>
              <button onClick={() => setState(p => ({ ...p, isSelectingPickMethod: false }))} className="text-slate-500 font-black mt-8 block w-full text-lg">إلغاء التقرير</button>
            </div>
          </div>
        </div>
      )}

      {state.isAddingAlert && state.selectedLocation && (
        <AlertForm location={state.selectedLocation} onCancel={() => setState(p => ({ ...p, isAddingAlert: false, selectedLocation: null }))} onSubmit={submitAlert} />
      )}

      {state.isAddingAlert && !state.selectedLocation && (
        <div className="absolute top-44 left-1/2 -translate-x-1/2 z-[5000] bg-red-600 text-white px-12 py-6 rounded-full font-black shadow-2xl animate-bounce border-2 border-white/20 whitespace-nowrap text-xl">
          انقر على الخريطة لتحديد موقع التهديد
        </div>
      )}

      {state.showAdminLogin && (
        <div className="fixed inset-0 z-[10001] bg-black/98 backdrop-blur-3xl flex items-center justify-center p-8 text-center">
          <div className="bg-[#0c111d] w-full max-w-md p-16 rounded-[5rem] border border-slate-800 shadow-2xl relative">
            <button onClick={() => setState(p => ({ ...p, showAdminLogin: false }))} className="absolute top-12 right-12 text-slate-600 text-3xl hover:text-white transition-colors">×</button>
            <div className="w-24 h-24 bg-amber-500/10 text-amber-500 rounded-[2rem] flex items-center justify-center mx-auto mb-10 shadow-2xl border border-amber-500/20">{ICONS.LOCK}</div>
            <h2 className="text-3xl font-black text-white mb-12">الدخول المحمي</h2>
            <form onSubmit={handleAdminLogin} className="space-y-5">
              <input type="text" placeholder="رقم المعرف" className="w-full bg-slate-900 border border-slate-800 p-6 rounded-3xl text-white text-center font-black text-xl outline-none focus:border-amber-500 transition-all" value={adminAuth.user} onChange={e => setAdminAuth(p => ({ ...p, user: e.target.value }))} />
              <input type="password" placeholder="كلمة المرور" className="w-full bg-slate-900 border border-slate-800 p-6 rounded-3xl text-white text-center font-black text-xl outline-none focus:border-amber-500 transition-all" value={adminAuth.pass} onChange={e => setAdminAuth(p => ({ ...p, pass: e.target.value }))} />
              {adminAuth.error && <p className="text-red-500 font-bold animate-shake">{adminAuth.error}</p>}
              <button type="submit" className="w-full bg-amber-600 p-6 rounded-3xl font-black text-slate-950 text-xl shadow-2xl mt-8 active:scale-95 transition-transform hover:bg-amber-500">تفعيل لوحة السيطرة</button>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed top-36 right-10 left-10 lg:left-auto lg:w-[400px] z-[10002] bg-red-600 text-white p-8 rounded-[2rem] font-black shadow-[0_40px_80px_-15px_rgba(220,38,38,0.5)] animate-in slide-in-from-right duration-500 border-2 border-white/20">
          <div className="flex items-center gap-6">
            <div className="w-12 h-12 bg-white/20 rounded-2xl flex items-center justify-center animate-pulse">{ICONS.DANGER}</div>
            <span className="text-lg">{toast.message}</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
