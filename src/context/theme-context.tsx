'use client'
import { createContext, useContext, useEffect } from 'react'
type Theme = 'light' | 'dark' | 'system'
const ThemeContext = createContext<{theme:Theme;setTheme:(theme:Theme)=>void;resolvedTheme:'light'|'dark'}>({theme:'light',setTheme:()=>{},resolvedTheme:'light'})
export function ThemeProvider({children}:{children:React.ReactNode}){useEffect(()=>{document.documentElement.classList.remove('dark');document.documentElement.style.colorScheme='light'},[]);return <ThemeContext.Provider value={{theme:'light',resolvedTheme:'light',setTheme:()=>{}}}>{children}</ThemeContext.Provider>}
export const useTheme=()=>useContext(ThemeContext)

