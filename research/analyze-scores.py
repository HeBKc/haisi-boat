"""Summarize paired pre/post scores after collection from the study template."""

import argparse
import csv
import re
from pathlib import Path
from statistics import mean, median


TEMPLATE = Path(__file__).with_name('score-template.csv')
ITEMS = ('构件辨认', '进水范围判断', '进水解释')
MAXIMA = (2, 2, 4)


def load_scores(path):
    with TEMPLATE.open(encoding='utf-8-sig', newline='') as template:
        columns = next(csv.reader(template))
    with path.open(encoding='utf-8-sig', newline='') as source:
        reader = csv.DictReader(source)
        if reader.fieldnames != columns:
            raise ValueError('CSV 表头须与 score-template.csv 一致')
        seen = set()
        complete, incomplete = [], []
        for row in reader:
            line = reader.line_num
            if None in row or any(value is None for value in row.values()):
                raise ValueError(f'第 {line} 行字段数与表头不符')
            participant, version, device, minutes, help_used, reason, *raw = (
                row[column].strip() for column in columns
            )
            if not re.fullmatch(r'S\d{2,}', participant) or participant in seen:
                raise ValueError(f'第 {line} 行编号须为唯一匿名编号（如 S01）')
            seen.add(participant)
            scores = []
            for value, maximum in zip(raw, MAXIMA * 2):
                if value == '':
                    scores.append(None)
                elif re.fullmatch(r'[0-4]', value) and int(value) <= maximum:
                    scores.append(int(value))
                else:
                    raise ValueError(f'第 {line} 行存在超出题目范围的得分')
            if None in scores:
                if not reason:
                    raise ValueError(f'第 {line} 行请填写缺测原因')
                incomplete.append((participant, reason))
            else:
                if not version:
                    raise ValueError(f'第 {line} 行请填写体验版本')
                complete.append((participant, version, scores[:3], scores[3:]))
    if not complete:
        raise ValueError('没有可配对的正式数据')
    if len({version for _, version, _, _ in complete}) != 1:
        raise ValueError('配对记录包含多个版本，应分别汇总并说明版本差异')
    return complete, incomplete


def summarize(pairs, missing):
    before = [sum(pre) for _, _, pre, _ in pairs]
    after = [sum(post) for _, _, _, post in pairs]
    gains = [post - pre for pre, post in zip(before, after)]
    yield '# 海丝造船坊正式前后测汇总'
    yield ''
    yield f'共登记 {len(pairs) + len(missing)} 人。完成配对 {len(pairs)} 人，缺测 {len(missing)} 人。'
    yield f'前测平均 {mean(before):.2f} 分，中位数 {median(before):g} 分。'
    yield f'后测平均 {mean(after):.2f} 分，中位数 {median(after):g} 分。'
    yield f'平均增分 {mean(gains):+.2f} 分，个体增分范围 {min(gains):+d} 至 {max(gains):+d} 分。'
    yield ''
    yield '| 题目 | 满分 | 前测均分 | 后测均分 | 前测满分人数 | 后测满分人数 |'
    yield '| --- | ---: | ---: | ---: | ---: | ---: |'
    for index, (name, maximum) in enumerate(zip(ITEMS, MAXIMA)):
        pre = [pre[index] for _, _, pre, _ in pairs]
        post = [post[index] for _, _, _, post in pairs]
        yield f'| {name} | {maximum} | {mean(pre):.2f} | {mean(post):.2f} | {pre.count(maximum)} | {post.count(maximum)} |'
    yield ''
    yield '| 匿名编号 | 前测 | 后测 | 增分 |'
    yield '| --- | ---: | ---: | ---: |'
    for (participant, _, _, _), pre, post, gain in zip(pairs, before, after, gains):
        yield f'| {participant} | {pre} | {post} | {gain:+d} |'
    if missing:
        yield ''
        yield '缺测记录'
        yield ''
        for participant, reason in missing:
            yield f'- {participant}　{reason}'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('scores', type=Path)
    parser.add_argument('output', type=Path, help='new Markdown summary file')
    args = parser.parse_args()
    try:
        pairs, missing = load_scores(args.scores)
        with args.output.open('x', encoding='utf-8', newline='\n') as output:
            output.write('\n'.join(summarize(pairs, missing)) + '\n')
    except (ValueError, OSError) as error:
        parser.exit(1, str(error) + '\n')


if __name__ == '__main__':
    main()
