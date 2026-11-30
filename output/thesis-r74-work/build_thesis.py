from pathlib import Path

from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor


WORK = Path(__file__).resolve().parent
ROOT = WORK.parents[1]
TEMPLATE = ROOT / 'handoff-inputs' / 'school' / '文件2：论文格式.docx'
TITLE = '海丝造船坊的交互式造船与试航模拟设计'
AUTHORS = '何秉科、沈若凡、薛雨新、林睿博、晋美朗杰'
OUTPUT = ROOT / 'output' / '课题完成计划' / f'{TITLE}（技术修订版）.docx'


def configure_font(run, name, size, bold=False):
    font = run.font
    font.name = name
    font.size = Pt(size)
    font.bold = bold
    font.italic = False
    font.color.rgb = RGBColor(0, 0, 0)
    fonts = run._element.get_or_add_rPr().rFonts
    for attribute in ('eastAsia', 'ascii', 'hAnsi', 'cs'):
        fonts.set(qn(f'w:{attribute}'), name)


def add_paragraph(doc, value='', *, style='Normal', name='仿宋', size=12,
                  bold=False, align=WD_ALIGN_PARAGRAPH.LEFT, indent=False,
                  keep_with_next=False, keep_lines=False, new_page=False):
    paragraph = doc.add_paragraph(style=style)
    paragraph.alignment = align
    fmt = paragraph.paragraph_format
    fmt.space_before = Pt(0)
    fmt.space_after = Pt(0)
    fmt.line_spacing = 1.5
    fmt.keep_with_next = keep_with_next
    fmt.keep_together = keep_lines
    fmt.page_break_before = new_page
    fmt.widow_control = True
    fmt.left_indent = Pt(0)
    fmt.right_indent = Pt(0)
    fmt.first_line_indent = Pt(24 if indent else 0)
    ppr = paragraph._p.get_or_add_pPr()
    ppr.ind.set(qn('w:firstLineChars'), '200' if indent else '0')
    # Keep the template's section grid while applying its explicit 1.5 spacing.
    snap = OxmlElement('w:snapToGrid')
    snap.set(qn('w:val'), '0')
    ppr.insert_element_before(snap, 'w:spacing')
    run = paragraph.add_run(value)
    configure_font(run, name, size, bold)
    return paragraph, run


def add_figure(doc, specification):
    _, filename, caption = specification.split('|', 2)
    _, run = add_paragraph(doc, align=WD_ALIGN_PARAGRAPH.CENTER,
                           keep_with_next=True, keep_lines=True)
    picture = run.add_picture(str(ROOT / filename), width=Cm(14))
    picture._inline.docPr.set('descr', caption)
    add_paragraph(doc, caption, align=WD_ALIGN_PARAGRAPH.CENTER, keep_lines=True)


def build():
    doc = Document(TEMPLATE)
    for name, level in (('Title', None), ('Heading 1', 0), ('Heading 2', 1)):
        style = doc.styles.add_style(name, WD_STYLE_TYPE.PARAGRAPH, builtin=True)
        style.base_style = doc.styles['Normal']
        if level is not None:
            outline = OxmlElement('w:outlineLvl')
            outline.set(qn('w:val'), str(level))
            style.element.get_or_add_pPr().append(outline)
    body = doc._element.body
    for element in list(body):
        if element.tag != qn('w:sectPr'):
            body.remove(element)
    for rel in list(doc.part.rels.values()):
        if rel.reltype.endswith('/image'):
            doc.part.drop_rel(rel.rId)
    state = 'front'
    source = (WORK / 'manuscript.md').read_text(encoding='utf-8-sig')
    for value in source.splitlines():
        if not value:
            continue
        if value == '# ' + TITLE:
            add_paragraph(doc, TITLE, style='Title', name='黑体', size=15,
                          align=WD_ALIGN_PARAGRAPH.CENTER, keep_with_next=True)
            for line in (f'班级________　{AUTHORS}', '指导老师________'):
                add_paragraph(doc, line, name='楷体', size=14,
                              align=WD_ALIGN_PARAGRAPH.CENTER, keep_with_next=True)
        elif value == '@references':
            state = 'references'
            add_paragraph(doc, keep_with_next=True)
            add_paragraph(doc, '参考文献', name='黑体', bold=True,
                          keep_with_next=True)
        elif value == '@appendix':
            state = 'appendix'
        elif value.startswith('@figure|'):
            add_figure(doc, value)
        elif value.startswith('# '):
            if state == 'front':
                state = 'body'
                add_paragraph(doc, keep_with_next=True)
            if state == 'appendix':
                add_paragraph(doc, value[2:], style='Heading 1', name='宋体',
                              size=14, new_page=True, keep_with_next=True)
            else:
                add_paragraph(doc, value[2:], style='Heading 1', name='黑体',
                              bold=True, keep_with_next=True)
        elif value.startswith('## '):
            add_paragraph(doc, value[3:], style='Heading 2',
                          name='宋体' if state == 'appendix' else '黑体',
                          bold=True, keep_with_next=True)
        elif state == 'front':
            add_paragraph(doc, value, name='楷体',
                          keep_with_next=value.startswith('【'), keep_lines=True)
        else:
            add_paragraph(doc, value, name='宋体' if state == 'appendix' else '仿宋',
                          indent=True, keep_lines=state == 'references')

    properties = doc.core_properties
    properties.title = TITLE
    properties.author = AUTHORS
    properties.subject = '海上丝绸之路科普与交互式船舶模拟'
    properties.keywords = '海上丝绸之路, 交互式科普, 木船建造, 试航模拟, 水密隔舱'
    properties.comments = ''
    properties.last_modified_by = AUTHORS.split('、')[0]
    doc.save(OUTPUT)
    return OUTPUT


if __name__ == '__main__':
    print(build())
