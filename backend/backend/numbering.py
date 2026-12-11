def next_number(model, field, organization, prefix, width=5, start=0):
    """Next running number for an organization, e.g. ORD-00001, ORD-00002 ...

    Only values that start with `prefix` and end in digits are counted, so the old
    demo values (DEMO-ORD-00160 ...) never clash with new ones.
    """
    values = model.objects.filter(
        organization=organization, **{f"{field}__startswith": prefix}
    ).values_list(field, flat=True)

    highest = start
    for value in values:
        tail = value[len(prefix):]
        if tail.isdigit():
            highest = max(highest, int(tail))
    return f"{prefix}{highest + 1:0{width}d}"
