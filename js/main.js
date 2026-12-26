/* ============================================
   Main v3 — 核心逻辑
   滚动进度条、鼠标光效、主题切换、新闻折叠
   ============================================ */

document.addEventListener('DOMContentLoaded', () => {

  // --- Navbar scroll effect ---
  const navbar = document.getElementById('navbar');
  window.addEventListener('scroll', () => {
    if (window.scrollY > 20) {
      navbar.classList.add('scrolled');
    } else {
      navbar.classList.remove('scrolled');
    }
  }, { passive: true });

  // --- Active nav link highlight ---
  const sections = document.querySelectorAll('section[id]');
  const navLinks = document.querySelectorAll('.nav-link');

  window.addEventListener('scroll', () => {
    let current = '';
    sections.forEach(section => {
      const sectionTop = section.offsetTop - 100;
      if (window.scrollY >= sectionTop) {
        current = section.getAttribute('id');
      }
    });
    navLinks.forEach(link => {
      link.classList.remove('active');
      if (link.getAttribute('href') === '#' + current) {
        link.classList.add('active');
      }
    });
  }, { passive: true });

  // --- Random Quote ---
  const quotes = [
    { text: 'The only way to do great work is to love what you do.', author: 'Steve Jobs' },
    { text: 'Research is to see what everybody else has seen, and to think what nobody else has thought.', author: 'Albert Szent-Györgyi' },
    { text: 'Stay hungry, stay foolish.', author: 'Stewart Brand' },
    { text: 'The best way to predict the future is to invent it.', author: 'Alan Kay' },
    { text: 'Science is organized knowledge. Wisdom is organized life.', author: 'Immanuel Kant' },
    { text: 'Innovation distinguishes between a leader and a follower.', author: 'Steve Jobs' },
  ];
  const randomQuote = quotes[Math.floor(Math.random() * quotes.length)];
  const quoteText = document.getElementById('hero-quote-text');
  const quoteAuthor = document.getElementById('hero-quote-author');
  if (quoteText) quoteText.textContent = randomQuote.text;
  if (quoteAuthor) quoteAuthor.textContent = '— ' + randomQuote.author;

  // --- Scroll Progress Bar ---
  const progressBar = document.getElementById('scroll-progress');

  window.addEventListener('scroll', () => {
    const scrollTop = window.scrollY;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const progress = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
    progressBar.style.width = progress + '%';
  }, { passive: true });

  // --- Cursor Glow Effect ---
  const cursorGlow = document.getElementById('cursor-glow');
  let mouseX = 0, mouseY = 0;
  let glowX = 0, glowY = 0;

  document.addEventListener('mousemove', (e) => {
    mouseX = e.clientX;
    mouseY = e.clientY;
    cursorGlow.classList.add('active');
  });

  document.addEventListener('mouseleave', () => {
    cursorGlow.classList.remove('active');
  });

  // Smooth cursor follow with requestAnimationFrame
  function animateGlow() {
    glowX += (mouseX - glowX) * 0.08;
    glowY += (mouseY - glowY) * 0.08;
    cursorGlow.style.left = glowX + 'px';
    cursorGlow.style.top = glowY + 'px';
    requestAnimationFrame(animateGlow);
  }
  animateGlow();

  // --- Theme Toggle ---
  const themeToggle = document.getElementById('theme-toggle');
  const html = document.documentElement;

  const savedTheme = localStorage.getItem('theme') ||
    (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  html.setAttribute('data-theme', savedTheme);
  updateThemeIcon(savedTheme);

  themeToggle.addEventListener('click', () => {
    const current = html.getAttribute('data-theme');
    const next = current === 'light' ? 'dark' : 'light';
    html.setAttribute('data-theme', next);
    localStorage.setItem('theme', next);
    updateThemeIcon(next);
  });

  function updateThemeIcon(theme) {
    const icon = themeToggle.querySelector('i');
    icon.className = theme === 'light' ? 'fas fa-moon' : 'fas fa-sun';
  }

  // --- Back to Top ---
  const backToTop = document.getElementById('back-to-top');

  window.addEventListener('scroll', () => {
    if (window.scrollY > 400) {
      backToTop.classList.add('visible');
    } else {
      backToTop.classList.remove('visible');
    }
  }, { passive: true });

  backToTop.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // --- Smooth scroll for anchor links ---
  document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', (e) => {
      const target = document.querySelector(anchor.getAttribute('href'));
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  // --- Floating Particles ---
  createParticles();

});

// --- Floating Particles (墨点质感) ---
function createParticles() {
  const count = 6;

  for (let i = 0; i < count; i++) {
    const particle = document.createElement('div');
    particle.className = 'particle';
    particle.style.left = Math.random() * 100 + 'vw';
    const size = Math.random() * 2 + 1;
    particle.style.width = size + 'px';
    particle.style.height = size + 'px';
    particle.style.background = 'var(--text-primary)';
    particle.style.animationDuration = (Math.random() * 25 + 20) + 's';
    particle.style.animationDelay = (Math.random() * 20) + 's';
    particle.style.opacity = (Math.random() * 0.05 + 0.03).toString();
    document.body.appendChild(particle);
  }
}

// --- News Toggle ---
function toggleNews() {
  const hiddenItems = document.querySelectorAll('.news-hidden');
  const btn = document.getElementById('news-toggle');
  const isHidden = hiddenItems[0] && hiddenItems[0].style.display === 'none';

  hiddenItems.forEach(item => {
    item.style.display = isHidden ? 'flex' : 'none';
  });

  btn.textContent = isHidden
    ? (currentLang === 'en' ? 'Show Less ▲' : '收起 ▲')
    : (currentLang === 'en' ? 'Show More ▼' : '展开更多 ▼');
}

// --- Mobile Menu Toggle ---
function toggleMobileMenu() {
  const links = document.getElementById('navbar-links');
  links.classList.toggle('open');
}

// Close mobile menu when clicking a link
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', () => {
      document.getElementById('navbar-links').classList.remove('open');
    });
  });
});

// --- Language Toggle ---
let currentLang = localStorage.getItem('lang') || 'en';

function toggleLanguage() {
  currentLang = currentLang === 'en' ? 'zh' : 'en';
  localStorage.setItem('lang', currentLang);
  applyLanguage();
}

function applyLanguage() {
  const label = document.getElementById('lang-label');
  const aboutEn = document.getElementById('about-en');
  const aboutCn = document.getElementById('about-cn');
  const heroTagline = document.getElementById('hero-tagline');
  const highlightBox = document.getElementById('highlight-box');

  // Update language toggle button label
  if (label) {
    label.textContent = currentLang === 'en' ? '中文' : 'EN';
  }

  // Toggle About content
  if (aboutEn && aboutCn) {
    if (currentLang === 'zh') {
      aboutEn.style.display = 'none';
      aboutCn.style.display = 'block';
    } else {
      aboutEn.style.display = 'block';
      aboutCn.style.display = 'none';
    }
  }

  // Update hero tagline
  if (heroTagline) {
    if (currentLang === 'zh') {
      heroTagline.innerHTML = '<span class="tagline-item">五邑大学 本科生</span><span class="tagline-sep">|</span><span class="tagline-item">软件工程</span><span class="tagline-sep">|</span><span class="tagline-item tagline-accent">研究方向：AI Agent、LLM、BCI & Diffusion Model</span>';
    } else {
      heroTagline.innerHTML = '<span class="tagline-item">Undergraduate at <a href="https://www.wyu.edu.cn">Wuyi University</a></span><span class="tagline-sep">|</span><span class="tagline-item">Software Engineering</span><span class="tagline-sep">|</span><span class="tagline-item tagline-accent">Research: AI Agent, LLM, BCI & Diffusion Model</span>';
    }
  }

  // Update highlight box
  if (highlightBox) {
    if (currentLang === 'zh') {
      highlightBox.innerHTML = '<strong>🎯 未来计划：</strong>保持对计算机科学和人工智能的纯粹好奇心，深入探索感兴趣的研究方向。希望能在科研中找到真正热爱的问题，与志同道合的伙伴一起做出有意义的贡献。同时也期待在算法竞赛中继续挑战自我，享受解题的乐趣。';
    } else {
      highlightBox.innerHTML = '<strong>🎯 Future Plan:</strong> Maintain a genuine curiosity for computer science and AI, and dive deep into research directions I am truly passionate about. I look forward to finding problems I genuinely love and making meaningful contributions alongside like-minded peers. I also look forward to continuing to challenge myself in competitive programming and enjoying the thrill of problem-solving.';
    }
  }

  // Update nav titles with data-i18n
  const translations = {
    nav_about: { en: 'About', zh: '关于' },
    nav_education: { en: 'Education', zh: '教育背景' },
    nav_research: { en: 'Research', zh: '科研经历' },
    nav_news: { en: 'News', zh: '新闻动态' },
    nav_publications: { en: 'Publications', zh: '学术论文' },
    nav_projects: { en: 'Projects', zh: '研究项目' },
    nav_honors: { en: 'Honors & Awards', zh: '荣誉奖项' },
    nav_gallery: { en: 'Gallery', zh: '相册' },
    nav_contact: { en: 'Contact', zh: '联系方式' },
    nav_social: { en: 'Social', zh: '社交' },
    nav_skills: { en: 'Skills', zh: '技术栈' },
    skill_lang: { en: 'Languages', zh: '编程语言' },
    skill_fw: { en: 'Frameworks', zh: '框架工具' },
    skill_ml: { en: 'ML / DL', zh: '机器学习' },
    skill_tools: { en: 'Tools', zh: '工具' },
    filter_all: { en: 'All', zh: '全部' },
    filter_conf: { en: 'Conferences', zh: '会议论文' },
    filter_journal: { en: 'Journals', zh: '期刊论文' },
    filter_preprint: { en: 'Preprints', zh: '预印本' },
    show_more: { en: 'Show More ▼', zh: '展开更多 ▼' },
    research_role: { en: 'Research Intern', zh: '科研实习生' },
    research_project1: { en: 'Automated Radiotherapy Planning System', zh: '放疗自动计划设计系统' },
    research_project2: { en: 'EEG Foundation Model', zh: '脑电基础模型' },
    research_org1: { en: '<a href="https://www.wyu.edu.cn">Wuyi University</a> · School of Electronic and Information Engineering', zh: '<a href="https://www.wyu.edu.cn">五邑大学</a> · 电子与信息工程学院' },
    research_org2: { en: '<a href="https://www.wyu.edu.cn">Wuyi University</a> · School of Electronic and Information Engineering', zh: '<a href="https://www.wyu.edu.cn">五邑大学</a> · 电子与信息工程学院' },
    edu_org: { en: '<a href="https://www.wyu.edu.cn">Wuyi University</a> · School of Electronic and Information Engineering', zh: '<a href="https://www.wyu.edu.cn">五邑大学</a> · 电子与信息工程学院' },
    edu_gpa: { en: 'GPA 4.00/5.00 | Avg Score 88/100 | Major Rank 1/40 | College Comprehensive Evaluation Rank 10/1528', zh: 'GPA 4.00/5.00 | 均分 88/100 | 专业排名 1/40 | 学院综合测评排名 10/1528' },
    edu_honors: { en: 'National Scholarship, Outstanding Student (University Level), First-Class Scholarship (University Level)', zh: '国家奖学金、校级优秀三好学生、校级一等奖学金' },
    news_paper1: { en: 'Our paper <em>“Hierarchical entropy and switching-time-regularized proton arc optimization with robust dose recovery”</em> has been <strong>accepted</strong> by <strong>Medical Physics</strong>.', zh: '论文《<em>Hierarchical entropy and switching-time-regularized proton arc optimization with robust dose recovery</em>》被 <strong>Medical Physics</strong> <strong>接收</strong>。' },
    pub_accepted: { en: 'Accepted', zh: '已接收' },
    pub_under_review: { en: 'Under Review', zh: '审稿中' },
    contact_location: { en: 'Wuyi University, School of Electronic and Information Engineering', zh: '五邑大学 电子与信息工程学院' },
    research_desc1_1: { en: 'Developing a multimodal data-driven automatic treatment planning Agent for radiotherapy, integrating multi-source clinical data (CT, dose, contours, protocols) to automate plan generation with clinical decision-support capabilities.', zh: '开发多模态数据驱动的放疗自动计划设计Agent，整合CT影像、剂量分布、OAR勾画及临床方案等多源数据，实现放疗计划的自动生成与临床决策支持' },
    research_desc2_1: { en: 'Developing a topology-aware and mask-pretrained EEG foundation model to improve decoding accuracy and cross-subject generalization in brain-computer interface systems.', zh: '开发基于拓扑感知与掩码预训练的脑电基础模型，提升脑电解码精度与跨被试泛化能力' },
    project1_title: { en: 'Multimodal Data-Driven Radiotherapy Auto-Planning Agent', zh: '多模态数据驱动的放疗自动计划设计Agent' },
    project1_badge: { en: 'Provincial Innovation Project', zh: '省级大创项目立项' },
    project1_desc: { en: 'The project combines CT, anatomical contours, dose, and prescriptions in a multimodal Agent for automated radiotherapy planning.', zh: '整合CT影像、解剖轮廓、剂量分布与处方信息，构建多模态Agent实现放疗计划的自动生成。' },
    project2_title: { en: 'Topology-Aware & Mask-Pretrained EEG Foundation Model', zh: '基于拓扑感知与掩码预训练的脑电基础模型' },
    project2_badge: { en: 'National Innovation Project', zh: '国家级大创项目立项' },
    project2_desc: { en: 'A topology-aware EEG foundation model that maps heterogeneous brain network structures for cross-subject decoding.', zh: '基于拓扑感知的脑电基础模型，建模异构脑网络结构以提升跨被试解码性能。' },
    project3_title: { en: 'WYU Feiyue Handbook', zh: '邑大飞跃手册' },
    project3_badge: { en: 'Building', zh: '构建中' },
    project3_desc: { en: 'A comprehensive freshman guide for Wuyi University, covering campus life, academic planning and course selection.', zh: '五邑大学新生入学指南，涵盖校园生活、学业规划与选课攻略。' },
    project4_title: { en: 'AI Frontier Exploration', zh: 'AI 前沿探索' },
    project4_desc: { en: 'Reproducing MedGPT, exploring Diffusion image generation and VLM multimodal understanding, tracking cutting-edge AI directions.', zh: '复现 MedGPT，探索 Diffusion 图像生成与 VLM 多模态理解，跟踪 AI 前沿方向。' },
    proj_mirage_title: { en: 'MirageStudio — AI Agent-Driven 3D Content Platform', zh: 'MirageStudio — AI Agent 驱动的 3D 内容创作平台' },
    proj_mirage_badge: { en: 'HKUST(GZ) Summer Project', zh: '港科广夏令营项目' },
    proj_mirage_desc: { en: 'A summer research project at HKUST(GZ): an AI-Agent-driven 3D content creation platform that fuses 3D Gaussian Splatting photo-to-3D scene reconstruction with cinematic AI visual effects. Full-stack, with a Spring Boot backend, a Vue frontend and a dedicated GPU inference service.', zh: '港科广夏令营期间的研究项目：AI Agent 驱动的 3D 内容创作平台，融合 3D Gaussian Splatting 照片转 3D 场景重建与 AI 电影级特效生成；前后端分离，包含 Spring Boot 后端、Vue 前端与独立 GPU 推理服务。' },
    proj_lostfound_title: { en: 'Smart Campus Lost & Found Platform', zh: '校园智能失物招领平台' },
    proj_lostfound_badge: { en: 'Full-Stack', zh: '全栈项目' },
    proj_lostfound_desc: { en: 'A full-stack campus lost-and-found platform built with Spring Boot + MyBatis-Plus + JSP, integrating TF-IDF intelligent matching, Item-CF personalized recommendation, WebSocket real-time notifications and a credit-scoring system.', zh: '基于 Spring Boot + MyBatis-Plus + JSP 的全栈校园失物招领平台，集成 TF-IDF 智能匹配、Item-CF 个性化推荐、WebSocket 实时通知与信用积分体系。' },
    proj_gym_title: { en: 'HKUST(GZ) Gym — Virtual Design Prototype', zh: '港科广体育馆 — 虚拟设计交互原型' },
    proj_gym_desc: { en: 'An interactive prototype for a smart gym design rooted in Christopher Alexander’s philosophy of living structure, exploring spatial generation and human-centred design through a modern TypeScript web app.', zh: '基于亚历山大「活力结构」设计哲学的智慧体育馆交互原型，以 TypeScript 现代 Web 应用探索空间生成与以人为本的设计。' },
    proj_qiaopi_title: { en: 'Qiaopi Reader — OCR & Interpretation System', zh: '侨批阅笺 — 图像识别与文本解读系统' },
    proj_qiaopi_desc: { en: 'A research-oriented reading system that chains OCR, traditional-to-simplified conversion and modern-language interpretation on a single page, turning photographed overseas Chinese letters (qiaopi) into aligned transcription, simplified text, vernacular translation and historical commentary.', zh: '将图像识别、繁简转换与文本解读串在同一页面的阅读系统，把侨批手稿照片变成可对照阅读的识别原文、简体转写、现代白话译文与历史解读。' },
    proj_memoframe_title: { en: 'MemoFrame — Image Creation & Memory Management App', zh: 'MemoFrame — 影像创作与记忆管理 APP' },
    proj_memoframe_desc: { en: 'An Android application for image creation and personal memory management, with a modular architecture spanning layout, data and animation layers, built as a mobile development capstone project.', zh: 'Android 应用程序开发课程大作业：影像创作与记忆管理 APP，采用模块化架构，覆盖界面布局、数据层与动画层。' },
    social_title: { en: 'Connect With Me', zh: '与我联系' },
    social_subtitle: { en: 'Find me across the web', zh: '在互联网上找到我' },
    social_github_desc: { en: 'Code repositories and open source projects', zh: '代码仓库与开源项目' },
    social_linkedin_desc: { en: 'Professional profile and network', zh: '职业档案与人脉网络' },
    social_zhihu_name: { en: 'Zhihu', zh: '知乎' },
    social_zhihu_desc: { en: 'Knowledge sharing and Q&A', zh: '知识分享与问答社区' },
    social_bilibili_name: { en: 'Bilibili', zh: '哔哩哔哩' },
    social_bilibili_desc: { en: 'Video content and tutorials', zh: '视频内容与教程' },
    social_wechat_name: { en: 'WeChat', zh: '微信' },
    social_wechat_desc: { en: 'Scan QR code to add', zh: '扫描二维码添加' },
    social_csdn_desc: { en: 'Technical blog posts', zh: '技术博客文章' },
    social_scholar_desc: { en: 'Academic publications and citations', zh: '学术论文与引用' },
    social_visit: { en: 'Visit', zh: '访问' },
    social_send: { en: 'Send', zh: '发送' },
    social_qr: { en: 'QR Code', zh: '二维码' },
    web_presence_title: { en: 'Find Me Online', zh: '学术主页' },
    nav_visitor_map: { en: 'Visitor Map', zh: '访客地图' },
    nav_visitor_stats: { en: 'Visitor Stats', zh: '访客统计' },
    visitor_map_note: { en: 'Visitor origins collected from anonymized geolocation data — no personal information is stored.', zh: '访客来源由匿名地理定位聚合而成，不记录任何个人信息。' },
    nav_algorithms: { en: 'Algorithms', zh: '算法' },
    nav_resources: { en: 'Resources', zh: '资源' },
    nav_cv: { en: 'CV', zh: '简历' },
    nav_friend_links: { en: 'Friend Links', zh: '友链' },
    friend_silencer76: { en: 'Code builds the world, algorithms change the future', zh: '代码构建世界，算法改变未来' },
    friend_add_link: { en: 'Add Your Link', zh: '交换友链' },
    friend_add_desc: { en: 'Want to exchange links? Contact me!', zh: '想要交换友链？联系我！' },
    nav_contact_form: { en: 'Send Me a Message', zh: '给我留言' },
    form_name: { en: 'Name', zh: '姓名' },
    form_email: { en: 'Email', zh: '邮箱' },
    form_subject: { en: 'Subject', zh: '主题' },
    form_message: { en: 'Message', zh: '留言内容' },
    form_send_btn: { en: 'Send Message', zh: '发送留言' },
    kb_eyebrow: { en: 'Algorithms / Notes & Templates', zh: '算法 / 笔记与模板' },
    kb_title: { en: 'Algorithm Notes', zh: '算法笔记' },
    kb_lead: { en: 'A growing collection of algorithm templates and working notes. Browse by topic or search across the notes.', zh: '持续整理的算法模板与学习笔记。可按主题浏览，或搜索全部笔记。' },
    kb_stat_notes: { en: ' notes', zh: ' 篇笔记' },
    kb_stat_templates: { en: ' template indexes', zh: ' 个模板索引' },
    kb_browse: { en: 'Browse topics', zh: '浏览分类' },
    kb_cat_all: { en: 'All notes', zh: '全部笔记' },
    kb_cat_templates: { en: 'Templates', zh: '算法模板' },
    kb_cat_vp: { en: 'VP Notes', zh: 'VP 复盘' },
    kb_side_note: { en: 'These notes evolve as my understanding changes.', zh: '笔记会随着理解加深持续更新。' },
    kb_search_label: { en: 'Search notes', zh: '搜索笔记' },
    kb_search_placeholder: { en: 'Search titles, topics, and tags…', zh: '搜索标题、主题与标签…' },
    kb_tag_label: { en: 'Tag', zh: '标签' },
    kb_all_tags: { en: 'All tags', zh: '全部标签' },
    kb_clear: { en: 'Clear filters', zh: '清除筛选' },
    kb_sorted: { en: 'Recently updated first', zh: '按最近更新排序' },
    kb_no_results: { en: 'No matching notes. Try a different keyword or clear the filters.', zh: '没有匹配的笔记，试试其他关键词或清除筛选条件。' },
    kb_oj_title: { en: 'Online Judges', zh: '在线判题平台' },
    cv_title: { en: 'Curriculum Vitae', zh: '个人简历' },
    cv_subtitle: { en: 'Academic and professional documents', zh: '学术与职业文档' },
    cv_resume_title: { en: 'Resume / CV', zh: '个人简历' },
    cv_resume_desc: { en: 'My academic resume including education, research experience, and publications', zh: '包含教育背景、科研经历和论文发表的学术简历' },
    cv_transcript_title: { en: 'Academic Transcript', zh: '成绩单' },
    cv_transcript_desc: { en: 'Official academic transcript from Wuyi University', zh: '五邑大学官方成绩单' },
    cv_preview: { en: 'Preview', zh: '预览' },
    cv_download: { en: 'Download', zh: '下载' },
    cv_views: { en: 'views', zh: '次浏览' },
    cv_intro: { en: 'Welcome to my document center. Here you can preview and download my academic resume and official transcript. Feel free to reach out if you need any additional information.', zh: '欢迎来到我的文档中心。在这里你可以预览和下载我的学术简历和官方成绩单。如需更多信息，请随时联系我。' },
    cv_updated: { en: 'Updated', zh: '更新于' },
    cv_no_preview: { en: 'Click Preview to view the document', zh: '点击预览查看文档' },
    cv_tip: { en: 'Tip: Click Preview to view the document online, or click Download to save a copy. View counts are tracked server-side (all visitors combined).', zh: '提示：点击预览可在线查看文档，点击下载可保存副本。浏览次数为服务端统计（所有访客汇总）。' },
    form_attachment: { en: 'Attachment (optional)', zh: '附件（可选）' },
    form_attachment_hint: { en: 'Click to upload or drag a file here', zh: '点击上传或拖拽文件到此处' },
    resources_title: { en: 'Academic Resources', zh: '学术资源导航' },
    resources_subtitle: { en: 'Curated links for conferences, learning materials, and useful tools', zh: '会议截止时间、学习资料与实用工具的精选链接' },
    resources_deadlines: { en: 'Conference Deadlines', zh: '会议截止时间' },
    resources_learning: { en: 'Learning Resources', zh: '学习资料' },
    resources_links: { en: 'Useful Links', zh: '实用链接' },
    resource_ccf_desc: { en: 'CCF recommended conference submission deadlines', zh: 'CCF推荐会议投稿截止日期查询' },
    resource_ai_deadlines_desc: { en: 'AI/ML top conference deadlines', zh: 'AI/ML顶会截止日期汇总' },
    resource_all_deadlines_desc: { en: 'Global academic conference deadline tracker', zh: '全球学术会议截止日期追踪' },
    resource_wikicfp_desc: { en: 'Call for papers and conference info', zh: 'CFP征集与会议信息' },
    resource_dl_desc: { en: 'Deep learning textbooks and course resources', zh: '深度学习经典教材与课程资源' },
    resource_pr_desc: { en: 'Paper reading methods and tool recommendations', zh: '论文阅读方法与工具推荐' },
    resource_prog_desc: { en: 'Programming languages and competitive programming resources', zh: '编程语言与算法竞赛学习资源' },
    resource_tools_desc: { en: 'Research tools and productivity software', zh: '科研工具与效率软件推荐' },
    link_scholar_desc: { en: 'Academic search', zh: '学术搜索' },
    link_semantic_desc: { en: 'AI-powered academic search', zh: 'AI驱动学术搜索' },
    link_connected_desc: { en: 'Paper relationship graphs', zh: '论文关系图谱' },
    link_arxiv_desc: { en: 'Preprint paper repository', zh: '预印本论文库' },
    link_pwc_desc: { en: 'Papers and code', zh: '论文与代码' },
  };

  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    if (translations[key] && translations[key][currentLang]) {
      const val = translations[key][currentLang];
      if (val.includes('<')) {
        el.innerHTML = val;
      } else {
        el.textContent = val;
      }
    }
  });

  // Update Show Less text too
  const showMoreBtn = document.getElementById('news-toggle');
  if (showMoreBtn) {
    const isExpanded = showMoreBtn.textContent.includes('Less') || showMoreBtn.textContent.includes('收起');
    if (isExpanded) {
      showMoreBtn.textContent = currentLang === 'en' ? 'Show Less ▲' : '收起 ▲';
    }
  }

  // Update HTML lang attribute
  document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';

  // Smooth transition
  document.body.style.opacity = '0.97';
  setTimeout(() => { document.body.style.opacity = '1'; }, 50);
}

// Apply saved language on load
document.addEventListener('DOMContentLoaded', () => {
  applyLanguage();
});

// --- Copy BibTeX ---
function copyBibtex(btn) {
  const block = btn.parentElement;
  const text = block.textContent.replace('Copy', '').trim();

  navigator.clipboard.writeText(text).then(() => {
    showCopyFeedback();
    btn.textContent = 'Copied!';
    setTimeout(() => { btn.textContent = 'Copy'; }, 2000);
  }).catch(() => {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    showCopyFeedback();
    btn.textContent = 'Copied!';
    setTimeout(() => { btn.textContent = 'Copy'; }, 2000);
  });
}

function showCopyFeedback() {
  const feedback = document.getElementById('copy-feedback');
  feedback.classList.add('show');
  setTimeout(() => { feedback.classList.remove('show'); }, 1500);
}
