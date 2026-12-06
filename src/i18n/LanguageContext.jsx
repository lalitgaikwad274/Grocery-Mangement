import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
} from 'react';
import { settingsService, DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES } from '../services/settingsService';
import { translations } from './translations';

const LanguageContext = createContext({
  language: DEFAULT_LANGUAGE,
  setLanguage: async () => {},
  t: key => key,
  translateCategory: cat => cat,
  translateUnit: unit => unit,
  translatePaymentMethod: method => method,
  isHindi: false,
});

const getNestedValue = (obj, path) => {
  if (!obj || typeof path !== 'string' || !path) {
    return undefined;
  }
  const parts = path.split('.');
  let current = obj;
  for (let i = 0; i < parts.length; i += 1) {
    if (current === undefined || current === null || typeof current !== 'object') {
      return undefined;
    }
    current = current[parts[i]];
  }
  return current;
};

const interpolate = (template, params) => {
  if (typeof template !== 'string' || !params) {
    return template;
  }
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) =>
    params[key] !== undefined && params[key] !== null ? String(params[key]) : ''
  );
};

export const LanguageProvider = ({ children }) => {
  const [language, setLanguageState] = useState(DEFAULT_LANGUAGE);

  useEffect(() => {
    let mounted = true;
    const loadLanguage = async () => {
      try {
        const saved = await settingsService.getLanguage();
        if (mounted && SUPPORTED_LANGUAGES.includes(saved)) {
          setLanguageState(saved);
        }
      } catch (err) {
        console.warn('Failed to load saved language:', err);
      }
    };
    loadLanguage();
    return () => {
      mounted = false;
    };
  }, []);

  const setLanguage = useCallback(async nextLang => {
    const valid = SUPPORTED_LANGUAGES.includes(nextLang) ? nextLang : DEFAULT_LANGUAGE;
    setLanguageState(valid);
    try {
      await settingsService.saveLanguage(valid);
    } catch (err) {
      console.error('Failed to persist language setting:', err);
    }
  }, []);

  const t = useCallback(
    (key, params) => {
      const currentDict = translations[language] || translations[DEFAULT_LANGUAGE];
      const fallbackDict = translations[DEFAULT_LANGUAGE];
      const raw = getNestedValue(currentDict, key) ?? getNestedValue(fallbackDict, key);
      if (typeof raw !== 'string') {
        return key;
      }
      return interpolate(raw, params);
    },
    [language]
  );

  const translateCategory = useCallback(
    category => {
      if (!category) {
        return '';
      }
      const key = `categories.${category}`;
      const translated = t(key);
      return translated === key ? category : translated;
    },
    [t]
  );

  const translateUnit = useCallback(
    unit => {
      if (!unit) {
        return '';
      }
      const clean = String(unit).trim();
      const key = `units.${clean.toLowerCase()}`;
      const translated = t(key);
      return translated === key ? clean : translated;
    },
    [t]
  );

  const translatePaymentMethod = useCallback(
    method => {
      if (!method) {
        return '';
      }
      const clean = String(method).trim().toLowerCase();
      const key = `paymentMethods.${clean}`;
      const translated = t(key);
      return translated === key ? clean.toUpperCase() : translated;
    },
    [t]
  );

  const value = useMemo(
    () => ({
      language,
      setLanguage,
      t,
      translateCategory,
      translateUnit,
      translatePaymentMethod,
      isHindi: language === 'hi',
    }),
    [language, setLanguage, t, translateCategory, translateUnit, translatePaymentMethod]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export const useTranslation = () => useContext(LanguageContext);
