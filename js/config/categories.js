// ============================================================
//  КАТЕГОРИИ ДОСТИЖЕНИЙ — иерархическая структура
//  Уровни: направление → категория → детали → результат
// ============================================================

export const CATEGORIES_CONFIG = {
    "спорт": {
        sub: {
            "гто": {
                sub: {
                    "золото": null,
                    "серебро": null,
                    "бронза": null,
                    "участник": null
                }
            },
            "соревнования": {
                sub: {
                    "вид спорта": {
                        inputType: 'text',
                        placeholder: 'Введите вид спорта (футбол, баскетбол...)',
                        sub: {
                            "золото": null,
                            "серебро": null,
                            "бронза": null,
                            "участник": null
                        }
                    }
                }
            },
            "личные достижения": {
                sub: {
                    "вид спорта": {
                        inputType: 'text',
                        placeholder: 'Введите вид спорта (футбол, баскетбол...)'
                    }
                }
            }
        }
    },
    "проект": {
        sub: {
            "шаг в будущее": {
                sub: {
                    "предмет": {
                        inputType: 'text',
                        placeholder: 'Введите предмет (физика, химия...)',
                        sub: {
                            "1 место": null,
                            "2 место": null,
                            "3 место": null,
                            "участник": null
                        }
                    }
                }
            },
            "интеллектуалы 21в.": {
                sub: {
                    "предмет": {
                        inputType: 'text',
                        placeholder: 'Введите предмет (физика, химия...)',
                        sub: {
                            "1 место": null,
                            "2 место": null,
                            "3 место": null,
                            "участник": null
                        }
                    }
                }
            },
            "прочее": {
                sub: {
                    "предмет": {
                        inputType: 'text',
                        placeholder: 'Введите предмет (физика, химия...)',
                        sub: {
                            "1 место": null,
                            "2 место": null,
                            "3 место": null,
                            "участник": null
                        }
                    }
                }
            }
        }
    },
    "олимпиада": {
        sub: {
            "олимп 74": {
                sub: {
                    "предмет": {
                        inputType: 'text',
                        placeholder: 'Введите предмет (математика, английский...)',
                        sub: {
                            "1 место": null,
                            "2 место": null,
                            "3 место": null,
                            "участник": null
                        }
                    }
                }
            },
            "сириус": {
                sub: {
                    "предмет": {
                        inputType: 'text',
                        placeholder: 'Введите предмет (математика, английский...)',
                        sub: {
                            "1 место": null,
                            "2 место": null,
                            "3 место": null,
                            "участник": null
                        }
                    }
                }
            },
            "всош": {
                sub: {
                    "предмет": {
                        inputType: 'text',
                        placeholder: 'Введите предмет (математика, английский...)',
                        sub: {
                            "1 место": null,
                            "2 место": null,
                            "3 место": null,
                            "участник": null
                        }
                    }
                }
            },
            "прочее": {
                sub: {
                    "предмет": {
                        inputType: 'text',
                        placeholder: 'Введите предмет (математика, английский...)',
                        sub: {
                            "1 место": null,
                            "2 место": null,
                            "3 место": null,
                            "участник": null
                        }
                    }
                }
            }
        }
    },
    "творчество": {
        sub: {
            "музыка": null,
            "изо": null
        }
    }
};

// Готовые варианты результата для выпадающего списка
export const PLACE_OPTIONS = [
    { value: 'золото', label: 'Золото' },
    { value: 'серебро', label: 'Серебро' },
    { value: 'бронза', label: 'Бронза' },
    { value: '1 место', label: '1 место' },
    { value: '2 место', label: '2 место' },
    { value: '3 место', label: '3 место' },
    { value: 'участник', label: 'Участник' }
];

// ============================================================
//  Путь категории: строка ↔ массив
//  «спорт/соревнования/вид спорта:Карате/золото»
// ============================================================

export function parseCategoryPath(categoryStr) {
    if (!categoryStr) return [];
    return categoryStr.split('/').map((s) => s.trim()).filter(Boolean);
}

export function buildCategoryPath(parts) {
    return parts.filter(Boolean).join('/');
}

// Человекочитаемый вид для карточки:
// «спорт → соревнования → вид спорта: Карате → золото»
export function formatCategoryPath(categoryStr) {
    const parts = parseCategoryPath(categoryStr);
    if (!parts.length) return 'без категории';
    return parts
        .map((p) => (p.includes(':') ? p.replace(':', ': ') : p))
        .join(' → ');
}

// Есть ли направление в конфиге (нужно при редактировании старых записей)
export function isValidDirection(name) {
    return Object.prototype.hasOwnProperty.call(CATEGORIES_CONFIG, name);
}