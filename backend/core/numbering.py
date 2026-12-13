def next_number(model, field, organization, prefix, width=5, start=0):
    values = model.objects.filter(
        organization=organization,
        **{f"{field}__startswith": prefix},
    ).values_list(field, flat=True)

    highest = start
    for value in values:
        suffix = value[len(prefix) :]
        if suffix.isdigit():
            highest = max(highest, int(suffix))
    return f"{prefix}{highest + 1:0{width}d}"
