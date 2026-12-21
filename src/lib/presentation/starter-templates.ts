import type { CategoryColor } from '#lib/domain/models/category-color.js';
import type { ImportCategory } from './json-import.js';

export type StarterTemplateId = 'exam' | 'dev' | 'language';

export interface StarterTemplate {
  readonly id: StarterTemplateId;
  readonly label: string;
  readonly description: string;
  readonly icon: string;
  readonly color: CategoryColor;
  readonly category: ImportCategory;
}

const TR_TEMPLATES: readonly StarterTemplate[] = [
  {
    id: 'exam',
    label: 'YKS / Sınav Hazırlık',
    description: 'TYT ve AYT temel dersleri, konu alt başlıkları ve haftalık çalışma görevleri.',
    icon: '🎯',
    color: 'amber',
    category: {
      name: 'YKS Hazırlık',
      icon: '🎯',
      color: 'amber',
      weight: 5,
      topics: [
        {
          name: 'Deneme & Analiz',
          tasks: [
            { title: 'Haftalık genel TYT denemesi çöz', icon: '📝', weight: 5 },
            { title: 'Yanlış ve boş soruları deftere geçir', icon: '📓', weight: 3 }
          ]
        }
      ],
      subcategories: [
        {
          name: 'Matematik',
          icon: '📐',
          color: 'teal',
          weight: 5,
          topics: [
            {
              name: 'Problemler',
              tasks: [
                { title: 'Sayı ve kesir problemleri 2 test', icon: '🧮', weight: 3 },
                { title: 'Hız ve yüzde problemleri tekrar', icon: '⏱️', weight: 3 }
              ]
            },
            {
              name: 'Fonksiyonlar',
              tasks: [
                { title: 'Konu özeti ve grafik yorumlama', icon: '📈', weight: 4 },
                { title: 'Bileşke ve ters fonksiyon soru çözümü', icon: '✏️', weight: 4 }
              ]
            }
          ],
          subcategories: []
        },
        {
          name: 'Türkçe',
          icon: '📚',
          color: 'sky',
          weight: 4,
          topics: [
            {
              name: 'Paragraf',
              tasks: [
                { title: 'Günlük 25 paragraf sorusu', icon: '📖', weight: 2 },
                { title: 'Ana düşünce ve yardımcı fikir analizi', icon: '🔍', weight: 2 }
              ]
            }
          ],
          subcategories: []
        },
        {
          name: 'Fen Bilimleri',
          icon: '🧪',
          color: 'emerald',
          weight: 4,
          topics: [
            {
              name: 'Fizik - Hareket',
              tasks: [
                { title: 'Doğrusal hareket formül tekrarı', icon: '🚀', weight: 3 },
                { title: 'Kavram soruları ve 2 test çözümü', icon: '✅', weight: 3 }
              ]
            }
          ],
          subcategories: []
        }
      ]
    }
  },
  {
    id: 'dev',
    label: 'Yazılım Geliştirme',
    description: 'Temel mühendislik, frontend/backend ve proje geliştirme çalışma planı.',
    icon: '💻',
    color: 'indigo',
    category: {
      name: 'Yazılım',
      icon: '💻',
      color: 'indigo',
      weight: 5,
      topics: [
        {
          name: 'Yan Proje',
          tasks: [
            { title: 'Haftalık MVP özelliğini planla', icon: '🗺️', weight: 3 },
            { title: 'Uygulama ve code review tamamla', icon: '🛠️', weight: 4 }
          ]
        }
      ],
      subcategories: [
        {
          name: 'Algoritmalar',
          icon: '🧩',
          color: 'violet',
          weight: 4,
          topics: [
            {
              name: 'Veri Yapıları',
              tasks: [
                { title: 'Hash map ve iki işaretçi 3 problem', icon: '⚡', weight: 3 },
                { title: 'Zaman ve bellek karmaşıklığı notları', icon: '📊', weight: 2 }
              ]
            }
          ],
          subcategories: []
        },
        {
          name: 'Frontend & Web',
          icon: '🎨',
          color: 'sky',
          weight: 4,
          topics: [
            {
              name: 'TypeScript & UI',
              tasks: [
                { title: 'Erişilebilir bileşen pratikleri', icon: '♿', weight: 3 },
                { title: 'Birim testleri yaz ve refactor et', icon: '🧪', weight: 3 }
              ]
            }
          ],
          subcategories: []
        },
        {
          name: 'Sistem Tasarımı',
          icon: '🏗️',
          color: 'teal',
          weight: 3,
          topics: [
            {
              name: 'Mimari Temeller',
              tasks: [
                { title: 'Önbellekleme ve kuyruk mimarisi oku', icon: '📘', weight: 3 },
                { title: 'Bir servis diyagramı çiz', icon: '📐', weight: 3 }
              ]
            }
          ],
          subcategories: []
        }
      ]
    }
  },
  {
    id: 'language',
    label: 'Dil Öğrenme',
    description: 'Kelime, dinleme, okuma ve konuşma becerileri için dengeli rutin.',
    icon: '🗣️',
    color: 'emerald',
    category: {
      name: 'Dil Öğrenme',
      icon: '🗣️',
      color: 'emerald',
      weight: 4,
      topics: [
        {
          name: 'Günlük Rutin',
          tasks: [
            { title: '20 yeni kelime tekrarı (SRS)', icon: '🗂️', weight: 2 },
            { title: '5 dakikalık günlük yazma pratiği', icon: '✍️', weight: 2 }
          ]
        }
      ],
      subcategories: [
        {
          name: 'Dinleme & Konuşma',
          icon: '🎧',
          color: 'teal',
          weight: 5,
          topics: [
            {
              name: 'Aktif Dinleme',
              tasks: [
                { title: '1 podcast bölümü dinle ve özetle', icon: '🎙️', weight: 3 },
                { title: '10 dakika shadowing pratiği yap', icon: '🔁', weight: 3 }
              ]
            }
          ],
          subcategories: []
        },
        {
          name: 'Okuma & Dilbilgisi',
          icon: '📖',
          color: 'amber',
          weight: 3,
          topics: [
            {
              name: 'Okuma Parçaları',
              tasks: [
                { title: '1 kısa makale oku ve not çıkar', icon: '📰', weight: 2 },
                { title: 'Yeni kalıplarla 5 örnek cümle kur', icon: '💡', weight: 2 }
              ]
            }
          ],
          subcategories: []
        }
      ]
    }
  }
];

const EN_TEMPLATES: readonly StarterTemplate[] = [
  {
    id: 'exam',
    label: 'Exam Prep',
    description: 'Core subjects, subtopics, and weekly practice tasks for structured exam study.',
    icon: '🎯',
    color: 'amber',
    category: {
      name: 'Exam Prep',
      icon: '🎯',
      color: 'amber',
      weight: 5,
      topics: [
        {
          name: 'Mock Tests & Review',
          tasks: [
            { title: 'Take one full timed practice test', icon: '📝', weight: 5 },
            { title: 'Log mistakes and weak concepts', icon: '📓', weight: 3 }
          ]
        }
      ],
      subcategories: [
        {
          name: 'Mathematics',
          icon: '📐',
          color: 'teal',
          weight: 5,
          topics: [
            {
              name: 'Word Problems',
              tasks: [
                { title: 'Solve 2 sets of ratio & rate problems', icon: '🧮', weight: 3 },
                { title: 'Review percentage shortcuts', icon: '⏱️', weight: 3 }
              ]
            },
            {
              name: 'Functions',
              tasks: [
                { title: 'Review graph transformations', icon: '📈', weight: 4 },
                { title: 'Practice inverse & composite functions', icon: '✏️', weight: 4 }
              ]
            }
          ],
          subcategories: []
        },
        {
          name: 'Reading & Verbal',
          icon: '📚',
          color: 'sky',
          weight: 4,
          topics: [
            {
              name: 'Comprehension',
              tasks: [
                { title: 'Daily 25 passage questions', icon: '📖', weight: 2 },
                { title: 'Analyze main idea & inference errors', icon: '🔍', weight: 2 }
              ]
            }
          ],
          subcategories: []
        },
        {
          name: 'Science',
          icon: '🧪',
          color: 'emerald',
          weight: 4,
          topics: [
            {
              name: 'Physics - Motion',
              tasks: [
                { title: 'Review kinematics formulas', icon: '🚀', weight: 3 },
                { title: 'Solve 2 conceptual problem sets', icon: '✅', weight: 3 }
              ]
            }
          ],
          subcategories: []
        }
      ]
    }
  },
  {
    id: 'dev',
    label: 'Software Engineering',
    description: 'Algorithms, frontend/web craft, system design, and side-project momentum.',
    icon: '💻',
    color: 'indigo',
    category: {
      name: 'Software',
      icon: '💻',
      color: 'indigo',
      weight: 5,
      topics: [
        {
          name: 'Side Project',
          tasks: [
            { title: 'Scope this week’s MVP slice', icon: '🗺️', weight: 3 },
            { title: 'Ship feature & review diff', icon: '🛠️', weight: 4 }
          ]
        }
      ],
      subcategories: [
        {
          name: 'Algorithms',
          icon: '🧩',
          color: 'violet',
          weight: 4,
          topics: [
            {
              name: 'Data Structures',
              tasks: [
                { title: 'Solve 3 hash map / two-pointer problems', icon: '⚡', weight: 3 },
                { title: 'Write time & space complexity notes', icon: '📊', weight: 2 }
              ]
            }
          ],
          subcategories: []
        },
        {
          name: 'Frontend & Web',
          icon: '🎨',
          color: 'sky',
          weight: 4,
          topics: [
            {
              name: 'TypeScript & UI',
              tasks: [
                { title: 'Practice accessible component patterns', icon: '♿', weight: 3 },
                { title: 'Add unit tests and refactor', icon: '🧪', weight: 3 }
              ]
            }
          ],
          subcategories: []
        },
        {
          name: 'System Design',
          icon: '🏗️',
          color: 'teal',
          weight: 3,
          topics: [
            {
              name: 'Architecture Basics',
              tasks: [
                { title: 'Read about caching & queues', icon: '📘', weight: 3 },
                { title: 'Sketch one service diagram', icon: '📐', weight: 3 }
              ]
            }
          ],
          subcategories: []
        }
      ]
    }
  },
  {
    id: 'language',
    label: 'Language Learning',
    description: 'Balanced routine for vocabulary, listening, speaking, and reading.',
    icon: '🗣️',
    color: 'emerald',
    category: {
      name: 'Language Learning',
      icon: '🗣️',
      color: 'emerald',
      weight: 4,
      topics: [
        {
          name: 'Daily Routine',
          tasks: [
            { title: 'Review 20 flashcards (SRS)', icon: '🗂️', weight: 2 },
            { title: 'Write a 5-minute journal entry', icon: '✍️', weight: 2 }
          ]
        }
      ],
      subcategories: [
        {
          name: 'Listening & Speaking',
          icon: '🎧',
          color: 'teal',
          weight: 5,
          topics: [
            {
              name: 'Active Listening',
              tasks: [
                { title: 'Listen to 1 podcast & summarize', icon: '🎙️', weight: 3 },
                { title: 'Do 10 minutes of shadowing', icon: '🔁', weight: 3 }
              ]
            }
          ],
          subcategories: []
        },
        {
          name: 'Reading & Grammar',
          icon: '📖',
          color: 'amber',
          weight: 3,
          topics: [
            {
              name: 'Reading Practice',
              tasks: [
                { title: 'Read 1 short article and take notes', icon: '📰', weight: 2 },
                { title: 'Write 5 example sentences', icon: '💡', weight: 2 }
              ]
            }
          ],
          subcategories: []
        }
      ]
    }
  }
];

export function getStarterTemplates(locale: 'tr' | 'en'): readonly StarterTemplate[] {
  return locale === 'tr' ? TR_TEMPLATES : EN_TEMPLATES;
}
