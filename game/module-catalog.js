export const moduleGroups=[
 ['learn','造船教学'],['build','建造与试航'],['culture','海丝文化'],['research','试验记录']
];
export const modules=[
 {id:'bulkhead',group:'learn',title:'船内放样与分舱',href:'./?lesson=bulkhead',summary:'沿船板安装舱壁，检查空间怎样被分隔。',start:'按任务提示制作舱壁并复查。'},
 {id:'seam',group:'learn',title:'出海前找漏缝',href:'./?lesson=seam',summary:'定位船底接缝，填补后重新检查。',start:'先检查，再定位和修补。'},
 {id:'flood',group:'learn',title:'相邻舱会进水吗',href:'./?lesson=flood',summary:'先预测，再比较密封与连通的进水结果。',start:'适合初次理解水密隔舱。'},
 {id:'wando',group:'learn',title:'贯梁与盲式桅槽',href:'./?lesson=wando',summary:'观察莞岛船的贯梁、榫眼和底板桅槽。',start:'模型含考古依据与教学估绘。'},
 {id:'workshop',group:'build',title:'自由船坞',href:'./?play=1',summary:'在刺桐港前继续本机蓝图，建造、查漏并下水试航。',start:'选构件后可移动、微调、对接和复制。'},
 {id:'loft',group:'build',title:'型线放样台',href:'./?workshop=loft',summary:'编辑船体型线，按板带下料。',start:'使用本机独立工作台存档。'},
 {id:'woodshop',group:'build',title:'实体木工台',href:'./?workshop=woodshop',summary:'开榫、挖卯、开槽和打孔。',start:'预览后应用加工，可撤销。'},
 {id:'joinery',group:'build',title:'接合与查漏练习',href:'./?workshop=joinery',summary:'用木销、榫卯、胶合和绳扎建立结构。',start:'结合后整体编辑，复查缝隙与空间。'},
 {id:'curved',group:'build',title:'曲木造船',href:'./?workshop=curved',summary:'调整板材弧度、端点和两端宽度。',start:'在结构树选择船板后加工。'},
 {id:'timber',group:'build',title:'逐板搭船',href:'./?workshop=timber',summary:'从直料船起点，观察实际围合与浮力。',start:'可拆底板再补回，对比检查结果。'},
 {id:'rig',group:'build',title:'帆作与操帆',href:'./?workshop=rig',summary:'调整帆面和帆骨，下水观察推进与侧推。',start:'帆作入口使用独立蓝图存档。'},
 {id:'interior',group:'build',title:'船内构造',href:'./?workshop=interior',summary:'观察肋骨、甲板、舱壁和连通空间。',start:'先打开剖面，再选择内构或检查。'},
 {id:'navigation',group:'culture',title:'看图寻港',href:'./navigation.html',summary:'依靠海图、罗盘与航海日志寻找澎湖。',start:'先量图再启航，推算位置并观测漂流。'},
 {id:'cargo',group:'culture',title:'泰兴号货物馆',href:'./cargo.html',summary:'观察五类出水陶瓷的器形、圈足和开合。',start:'每件介绍均附尺寸依据与估绘说明。'},
 {id:'harbor',group:'culture',title:'刺桐港与造船工具',href:'./harbor.html',summary:'参观宋元船场和传统工序，逐件观察二十件工具器械。',start:'选择工区或器械，移近查看构造与资料。'},
 {id:'comparison',group:'research',title:'隔舱进水对照',href:'./research/index.html',summary:'回放同一外板破损下的两种舱壁条件。',start:'页面显示保存的模拟记录。'}
];

export function currentModule(location){
 const params=new URLSearchParams(location.search);
 if(location.pathname.endsWith('/navigation.html'))return 'navigation';
 if(location.pathname.endsWith('/cargo.html'))return 'cargo';
 if(location.pathname.includes('/research/'))return 'comparison';
 if(location.pathname.endsWith('/harbor.html')||params.has('harbor'))return 'harbor';
 return params.get('lesson')||params.get('workshop')||'workshop';
}
