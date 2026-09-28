'use client';

import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';

// Toast 메시지 타입 정의
interface ToastContextType {
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string, type: 'success' | 'error' | 'info', id: number } | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = Date.now();
    setToast({ message, type, id });
    
    // 3초 후 자동으로 알림 사라짐
    setTimeout(() => {
      setToast((current) => current?.id === id ? null : current);
    }, 3000);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      
      {/* Toast UI 렌더링 영역 */}
      {toast && (
        <div className="fixed bottom-12 left-1/2 -translate-x-1/2 z-[100] transition-all duration-300 ease-out">
          <div className={`px-6 py-3 rounded-full shadow-xl font-bold text-sm flex items-center gap-3 ${
            toast.type === 'success' ? 'bg-gray-900 text-white' :
            toast.type === 'error' ? 'bg-red-600 text-white' :
            'bg-blue-600 text-white'
          }`}>
            <span className="text-lg">
              {toast.type === 'success' ? '✅' : toast.type === 'error' ? '🚨' : 'ℹ️'}
            </span>
            {toast.message}
          </div>
        </div>
      )}
    </ToastContext.Provider>
  );
}

// 다른 컴포넌트에서 쉽게 꺼내 쓸 수 있도록 Custom Hook 내보내기
export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within a ToastProvider');
  return context;
};