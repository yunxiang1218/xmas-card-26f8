/**
 * =====================================================================
 * yyt 12·25 圣诞生日专属网站 — 内容配置文件
 * ---------------------------------------------------------------------
 * 你可以直接用记事本或代码编辑器修改这里的文字、问题、选项、礼物名称和手写信！
 * 改完保存即可生效，不需要改动其他代码文件。
 * =====================================================================
 */
window.BIRTHDAY_CONFIG = {
  // 基本信息
  recipientName: "yyt",
  senderName: "sxm",
  birthdayPassword: "1225", // 4位数字口令（MMDD）

  // 锁屏页文案
  lockScreen: {
    stamp: "机密档案 · 仅限 yyt 本人",
    eyebrow: "身份核验中 / 请提交圣诞生日口令",
    title: "请输入档案密码",
    hint: "提示：这是一个每年都会和圣诞节一起被庆祝的日期。\n四位数字，格式：MMDD",
    buttonText: "验证身份 →",
    footerNote: "未授权人员请自觉去准备圣诞蛋糕 🎂",
    successTitle: "恭喜开锁成功！",
    successDesc: "生日档案已解封，yyt 本人请进场。\n正在启动圣诞生日惊喜程序……"
  },

  // 主页头部与 Hero 文案
  hero: {
    navTitle: "yyt · 圣诞生日档案",
    badge: "身份验证中 / yyt专属通道",
    targetText: "检测对象：yyt（疑似 12·25 圣诞寿星本人）",
    headlineBlack: "请证明你是 yyt 本人，",
    headlineAccent: "才能拆开为你准备的神秘礼物。",
    intro: "档案系统已启动。请依次完成身份验证与 3 道默契问答（每答对 1 题即可当场拆开 1 份礼物），再拼回那碗面，点亮属于你的圣诞星河！",
    startBtn: "开始本人验证 ↓",
    subNote: "⚠ 答错不要紧，有重新作答的机会，直到把礼物全部抱回家~"
  },

  // 第一关：九选三照片验证（最可爱的小猫咪）
  verifyGrid: {
    stepLabel: "第一关 / 图像验证码",
    title: "请找出以下图片中最可爱的小猫咪（多选）",
    sideNote: "系统需要确认你是寿星本人。\n请找出全部 3 张最可爱的小猫咪，真猫咪和干扰项会来捣乱哦。",
    boxHeader: "选择所有最可爱的小猫咪（共 3 张）",
    tip: "选出最可爱的小猫咪后点击验证。",
    btnIdle: "验证身份",
    btnPassed: "身份已确认 ✓",
    successMsg: "验证通过！系统认证：三张最可爱的小猫咪（也就是 yyt 本人）都找到了！继续前往领取礼物吧~",
    failTooFew: "好像还没找全哦，一共有 3 张最可爱的小猫咪呢！",
    failWrong: "诶~ 真猫咪和奇怪表情包只是来捣乱的！最可爱的小猫咪当然是 yyt 本人呀~"
  },

  // 第二关：3 道有奖问答（每答对一题，当场解锁并弹出对应的礼物！）
  // correctIndex: 0 代表 A，1 代表 B，2 代表 C，3 代表 D
  questions: [
    {
      id: "q1",
      tag: "QUESTION 01 / 03",
      question: "yyt最喜欢打什么游戏？",
      image: "",
      options: [
        "A. 和平精英",
        "B. 王者荣耀",
        "C. 瓦罗兰特",
        "D. 迷你世界"
      ],
      correctIndex: 2,
      wrongFeedback: "不对不对！再好好想想平时最爱打的是哪个游戏，重新选一次~",
      correctFeedback: "回答正确！瓦学妹认证通过，第一份礼物这就送上！",
      gift: {
        title: "礼物一 · 德芙圣诞雪花巧克力礼盒",
        voucherTitle: "凭此券找 sxm 兑换专属圣诞礼物",
        image: "assets/gift-1.jpg",
        desc: "限定雪花礼盒装的心形巧克力，愿你新的一岁每天都像拆开第一颗巧克力一样甜甜蜜蜜！"
      }
    },
    {
      id: "q2",
      tag: "QUESTION 02 / 03",
      question: "以下哪种麻将是yyt的最爱？",
      image: "",
      options: [
        "A. 四川麻将",
        "B. 长沙麻将",
        "C. 广东麻将",
        "D. 红中转转麻将"
      ],
      correctIndex: 3,
      wrongFeedback: "差一点点！再想想最爱胡牌的是哪一种麻将，再选一次~",
      correctFeedback: "答对啦！红中转转麻将永远的神，第二份礼物到手！",
      gift: {
        title: "礼物二 · 宫蝶米菲兔珊瑚绒保暖斗篷睡袍",
        voucherTitle: "凭此券找 sxm 兑换冬日暖暖战袍",
        image: "assets/gift-2.png",
        desc: "12 月 25 日出生的小寿星，冬天一定要穿得软乎乎、暖融融！换上米菲兔斗篷过个温暖自在的生日吧~"
      }
    },
    {
      id: "q3",
      tag: "QUESTION 03 / 03",
      question: "这张照片是yyt和sxm在哪里玩？",
      image: "assets/quiz-photo.jpg",
      options: [
        "A. 梅溪湖",
        "B. 后湖",
        "C. 西湖",
        "D. 松雅湖"
      ],
      correctIndex: 0,
      wrongFeedback: "不对哦~ 仔细看看背后的湖水和建筑，再猜一次吧！",
      correctFeedback: "宾果！就是梅溪湖！有湖光、有柳枝，还有一起笑得很好看的我们！",
      gift: {
        title: "礼物三 · YSL 自由之水香水礼盒",
        voucherTitle: "凭此券找 sxm 兑换专属香氛礼盒",
        image: "assets/gift-3.jpg",
        desc: "压轴礼物送上！YSL 自由之水香水配白色山茶花香薰，愿你新的一岁自由自在、闪闪发光，每天都被好闻的香气包围~"
      }
    }
  ],

  // 第三关（第四个问题）：吃乌冬面滑块拼图
  puzzle: {
    stepLabel: "终极关卡 / 吃面滑块拼图",
    title: "吃完这碗乌冬面，\n点亮你的圣诞星河",
    sideNote: "拖动这碗正在吃的乌冬面，\n让它严丝合缝回到原位。",
    image: "assets/puzzle-noodle.jpg",
    instruction: "按住下面滑块或直接拖动图中的面碗，放回缺口处。",
    successText: "拼图成功！正在为你点亮 12·25 星光圣诞树……",
    footerHint: "拼图完成后将自动进入 3D 粒子圣诞树惊喜动画（记得调高手机音量哦 🎵）"
  },

  // 粒子圣诞树结尾文字（已把原左侧“鎏金星河/圣夜织梦”改为生日祝福 + 树上信封提示）
  treeOverlay: {
    eyebrow: "DEC 25 · MERRY XMAS & HAPPY BIRTHDAY",
    line1: "祝 yyt",
    line2: "生日快乐",
    sub: "✦ 点击圣诞树上的信封，查收写给你的信 ✦",
    bottomTag: "FOR yyt · 12.25 CHRISTMAS BIRTHDAY EDITION",
    envelopeBadge: "点击拆信"
  },

  // 点击圣诞树上信封后展开的手写信 Demo 内容（后续你可以自由改成真情实感的小作文）
  letter: {
    header: "✉️ 给 yyt 的手写信（Demo）",
    salutation: "亲爱的 yyt：",
    paragraphs: [
      "12 月 25 日，圣诞快乐，更祝你生日快乐！🎄🎂",
      "一直觉得在圣诞节这天出生是一件特别浪漫的事——全世界的街道都在亮起彩灯、响起欢快的歌、飘起温柔的雪花（哪怕只是想象中的雪），好像连整个冬天都在顺便为你庆祝生日。",
      "所以今年我也想给你做一点不一样的小仪式感：先让你通关回答三个小问题把礼物一个一个抱回家，再把那张认真吃面的照片做成拼图，最后为你点亮这棵只属于你的星光圣诞树。",
      "这一年里，不管忙碌还是清闲，非常开心有一起吃好吃的、一起在梅溪湖边散步拍照的时光。希望新的一岁里，你依然胃口很好、心情很好、睡眠很好，所遇皆温柔，想要的总能实现！",
      "（注：当前这封手写信还是 Demo 占位内容，正式送出前可以随时在 config.js 里改成你最想对她说的话~）"
    ],
    signature: "永远祝你开心顺利的 sxm",
    date: "2026 年 12 月 25 日"
  }
};
