export const SOURCES = [
  {id:'archaeology', title:'福建省考古研究院 · 福建境内开展过哪些水下考古工作？',url:'https://wlt.fujian.gov.cn/hdjl/wdxd/202502/t20250221_6766714.htm',note:'原型的发现、发掘时间；残存尺度、隔舱与出土物。'},
  {id:'catalogue',title:'泉州市人民政府 · 后渚港宋代海船文物简介',url:'https://www.quanzhou.gov.cn/zfb/xxgk/zfxxgkzl/qzdt/qzyw/202402/t20240204_3002556.htm',note:'此简介记残长 24.20 米、残宽 9.15 米。'},
  {id:'bulkheads',title:'西澳大利亚博物馆 · 泉州船测绘',url:'https://museum.wa.gov.au/maritime-archaeology-db/sites/default/files/no._237_china_1997_report.pdf',note:'第 45 页讨论舱壁、肋骨与近龙骨的流水孔。'},
  {id:'craft',title:'联合国教科文组织 · 中国水密隔舱福船制造技艺',url:'https://ich.unesco.org/en/USL/watertight-bulkhead-technology-of-chinese-junks-00321',note:'福建传承工艺中的板缝连接与苎麻、石灰、桐油填缝。'},
];
export const PARTS = [
  {id:'keel',name:'龙骨',en:'KEEL',short:'船底的纵向骨架',text:'龙骨沿船底纵向延伸，是认识船体骨架的起点。在示意模型中沿纵向找到龙骨，再观察舱壁附近的横向构件。',fact:'出土船体保存了龙骨。肋骨与龙骨之间的固定方式仍需结合具体遗迹判断。',source:'archaeology',color:'#836047'},
  {id:'ribs',name:'肋骨',en:'FRAMES',short:'撑起船身的横向骨架',text:'肋骨沿横向撑起船体，与纵向构件共同形成骨架。拆解视图中，可以看见一根根肋骨如何依次排列。',fact:'测绘记载了贴近舱壁的肋骨及钉接迹象。规则排布仅用于帮助辨认横向构件。',source:'archaeology',color:'#bc9268'},
  {id:'hull',name:'船板',en:'HULL PLANKING',short:'围合船体的外壳',text:'船板围合骨架，形成船体外壳。船体排开水产生浮力；外壳破损时，水会从开口进入船舱。',fact:'原型船壳采用二层或三层船板叠合。模型以单层几何示意，未复刻叠板工艺。',source:'archaeology',color:'#a97048'},
  {id:'bulkheads',name:'水密舱壁',en:'WATERTIGHT BULKHEADS',short:'限制舱间进水扩散',text:'横向舱壁将内部隔成舱区。完整舱壁可以限制进水传播。舱间存在开口且两侧有水头差时，水可以经该开口流动。',fact:'考古记录为十二道隔舱板、十三舱。测绘还记录了近龙骨的舱壁流水孔。本模型使用五道舱壁模拟六舱。',source:'bulkheads',color:'#477d72'},
  {id:'rigging',name:'桅帆示意',en:'MAST & SAIL',short:'认识风帆与船体的关系',text:'帆将风的作用传递给船体。这里的桅帆帮助辨认整体外形；试验仅计算静水中的浮态，不计算风力或航速。',fact:'本版桅帆为展示性设计，属于待替换的上部结构示意，不代表考古复原结论。',source:null,color:'#d6bd8e'},
];
export const TASKS = [
 {id:'launch',no:'01',title:'装载下水',label:'载荷与吃水',description:'逐批装入货物，看看船会下沉多少。',goal:'在有货物的条件下，保持干舷不小于 0.35 m，横倾与纵倾均不超过 5°。',conclusion:'增加载荷，船需要排开更多的水来平衡重量，吃水通常随之增加。'},
 {id:'balance',no:'02',title:'平衡装载',label:'位置与姿态',description:'保持总质量不变，重新安排这批货物。',goal:'完成一次货物移动后，使船体横倾与纵倾都不超过 3°，干舷不小于 0.35 m。',conclusion:'总质量相同，货物位置仍会改变重心。横向和纵向均衡装载可减少静态倾斜。降低重心通常有利于初始稳性。'},
 {id:'damage',no:'03',title:'破损应对',label:'分舱与进水',description:'施加相同破损，比较水密与连通两种配置。',goal:'观察完整 120 秒，使进水局限在破损舱，干舷不小于 0.35 m，横倾与纵倾不超过 10°。',conclusion:'水密舱壁可以限制进水扩散；其效果仍取决于破损、载荷、密封及剩余浮力。'},
];
export const CARGO_TYPES = [
 {id:'ceramic',name:'陶瓷货箱',color:'#c18050',text:'陶瓷器见于出土遗物。模型中的标准箱用于比较装载位置，不代表古代包装或实际质量。'},
 {id:'spice',name:'香料货箱',color:'#758770',text:'沉船出土物包括香料和药物，为理解远洋货物运输提供了实物线索。箱重为教学设定。'},
];
export const QUIZ = [
 {q:'这件海船原型来自哪里、属于哪个时代？',options:['泉州湾，宋代','广州湾，明代','杭州湾，清代'],answer:0,explain:'产品以泉州湾宋代海船为文化原型。'},
 {q:'哪一个部件沿船底纵向延伸？',options:['水密舱壁','龙骨','货箱'],answer:1,explain:'龙骨是船底的纵向骨架。'},
 {q:'水密隔舱的主要作用是什么？',options:['让船完全不会沉没','让船跑得更快','限制局部破损后的进水扩散'],answer:2,explain:'水密舱壁限制进水传播，但不能保证任何条件下都不沉没。'},
 {q:'船体完整时，增加货物通常会怎样？',options:['吃水增加','吃水减小','完全不影响吃水'],answer:0,explain:'总质量增加，需要更大的排水体积来提供浮力。'},
 {q:'同质量的货物被移到更高处，重心会怎样？',options:['降低','升高','一定不变'],answer:1,explain:'重心是各部分质量与位置的加权平均。'},
 {q:'原型船壳有哪些结构特点？',options:['仅有一层金属板','没有肋骨','二层或三层船板叠合'],answer:2,explain:'公开考古资料记载船壳使用二层或三层船板叠合。'},
];
